import { getStore } from "@netlify/blobs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resetSecretKeyCache } from "./crypto";
import { getDb, getDbFilePath, resetDbConnection } from "./db";

const STORE_NAME = "papaflow";
const DB_BLOB = "state/papaflow.db";
const KEY_BLOB = "state/secret.key";
const LOCK_BLOB = "state/write.lock";
const LOCK_TTL_MS = 15_000;
const LOCK_WAIT_MS = 4_000;
const KEY_DIR = process.env.PAPAFLOW_DATA_DIR || path.join(os.tmpdir(), "papaflow-data");
const KEY_FILE = path.join(KEY_DIR, "secret.key");

interface BlobStore {
  get(key: string, options?: { type?: "text" | "arrayBuffer" }): Promise<ArrayBuffer | string | null>;
  set(key: string, data: ArrayBuffer | string, options?: { onlyIfNew?: boolean }): Promise<{ modified?: boolean } | void>;
  delete(key: string): Promise<void>;
}

function isServerless(): boolean {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL);
}

// Netlify Blobs is only available inside Netlify's runtime; on Vercel the
// app uses its per-instance temp SQLite file and self-signed session tokens.
function blobSyncEnabled(): boolean {
  if (process.env.VERCEL) return false;
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

function blobStore(consistency: "strong" | "eventual"): BlobStore {
  return getStore({ name: STORE_NAME, consistency }) as unknown as BlobStore;
}

function isStrongConsistencyError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /strong consistency|uncachedEdgeURL/i.test(message);
}

// Strong consistency needs the runtime to expose an uncached edge URL. When it
// doesn't, retry with eventual consistency instead of disabling sync entirely.
async function getBlobBuffer(key: string): Promise<ArrayBuffer | null> {
  try {
    const data = await blobStore("strong").get(key, { type: "arrayBuffer" });
    return data instanceof ArrayBuffer ? data : null;
  } catch (error) {
    if (!isStrongConsistencyError(error)) throw error;
    try {
      const data = await blobStore("eventual").get(key, { type: "arrayBuffer" });
      return data instanceof ArrayBuffer ? data : null;
    } catch (fallbackError) {
      if (!isStrongConsistencyError(fallbackError)) throw fallbackError;
      return null;
    }
  }
}

async function getBlobText(key: string): Promise<string | null> {
  try {
    const data = await blobStore("strong").get(key, { type: "text" });
    return typeof data === "string" ? data : null;
  } catch (error) {
    if (!isStrongConsistencyError(error)) throw error;
    try {
      const data = await blobStore("eventual").get(key, { type: "text" });
      return typeof data === "string" ? data : null;
    } catch (fallbackError) {
      if (!isStrongConsistencyError(fallbackError)) throw fallbackError;
      return null;
    }
  }
}

async function setBlob(key: string, data: ArrayBuffer | string, options?: { onlyIfNew?: boolean }): Promise<{ modified?: boolean } | void> {
  try {
    return await blobStore("strong").set(key, data, options);
  } catch (error) {
    if (!isStrongConsistencyError(error)) throw error;
    return await blobStore("eventual").set(key, data, options);
  }
}

async function deleteBlob(key: string): Promise<void> {
  try {
    await blobStore("strong").delete(key);
  } catch (error) {
    if (!isStrongConsistencyError(error)) throw error;
    await blobStore("eventual").delete(key);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Serialize database work inside one serverless instance so a refresh never
// swaps the SQLite file out from under another request.
let localQueue: Promise<unknown> = Promise.resolve();
function runLocalExclusive<T>(task: () => Promise<T>): Promise<T> {
  const result = localQueue.then(task, task);
  localQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function replaceFile(file: string, contents: Buffer) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temp, contents);
  fs.renameSync(temp, file);
}

function installDbFile(remote: Buffer) {
  const file = getDbFilePath();
  resetDbConnection();
  for (const suffix of ["-wal", "-shm"]) fs.rmSync(file + suffix, { force: true });
  replaceFile(file, remote);
}

async function refreshDbFromBlobUnlocked(): Promise<void> {
  if (!blobSyncEnabled()) return;
  try {
    const data = await getBlobBuffer(DB_BLOB);
    if (data && data.byteLength > 0) {
      const remote = Buffer.from(data);
      const file = getDbFilePath();
      let local: Buffer | null = null;
      try {
        local = fs.readFileSync(file);
      } catch {
        local = null;
      }
      if (!local || !local.equals(remote)) installDbFile(remote);
    }
    const keyData = await getBlobBuffer(KEY_BLOB);
    if (keyData && keyData.byteLength > 0) {
      const remoteKey = Buffer.from(keyData);
      let localKey: Buffer | null = null;
      try {
        localKey = fs.readFileSync(KEY_FILE);
      } catch {
        localKey = null;
      }
      if (!localKey || !localKey.equals(remoteKey)) {
        replaceFile(KEY_FILE, remoteKey);
        resetSecretKeyCache();
      }
    }
  } catch (error) {
    console.error("[papaflow] failed to refresh database from Netlify Blobs", error);
  }
}

async function acquireWriteLock(): Promise<string | null> {
  const owner = `${Date.now()}:${process.pid}:${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      const result = await setBlob(LOCK_BLOB, owner, { onlyIfNew: true });
      if (result?.modified !== false) return owner;
    } catch {
      /* keep retrying until the deadline */
    }
    try {
      const current = await getBlobText(LOCK_BLOB);
      const stamp = current ? Number(current.split(":")[0]) : NaN;
      if (current && (!Number.isFinite(stamp) || Date.now() - stamp > LOCK_TTL_MS)) {
        await deleteBlob(LOCK_BLOB);
        continue;
      }
    } catch {
      /* keep retrying until the deadline */
    }
    await sleep(75 + Math.random() * 100);
  }
  return null;
}

async function releaseWriteLock(owner: string): Promise<void> {
  try {
    const current = await getBlobText(LOCK_BLOB);
    if (current === owner) await deleteBlob(LOCK_BLOB);
  } catch (error) {
    console.error("[papaflow] failed to release write lock", error);
  }
}

async function persistDbUnlocked(): Promise<void> {
  if (!blobSyncEnabled()) return;
  try {
    const db = getDb();
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const data = fs.readFileSync(getDbFilePath());
    const dbBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    await setBlob(DB_BLOB, dbBuffer);
    try {
      const key = fs.readFileSync(KEY_FILE);
      const keyBuffer = key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer;
      await setBlob(KEY_BLOB, keyBuffer);
    } catch {
      /* no encryption key created yet */
    }
  } catch (error) {
    console.error("[papaflow] failed to persist database to Netlify Blobs", error);
  }
}

export function refreshDbFromBlob(): Promise<void> {
  return runLocalExclusive(() => refreshDbFromBlobUnlocked());
}

export function persistDb(): Promise<void> {
  return runLocalExclusive(() => persistDbUnlocked());
}

type Handler<Args extends unknown[]> = (...args: Args) => Promise<Response> | Response;

export function withDbRead<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return (...args: Args) =>
    runLocalExclusive(async () => {
      await refreshDbFromBlobUnlocked();
      return handler(...args);
    });
}

export function withDbWrite<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return (...args: Args) =>
    runLocalExclusive(async () => {
      const lockOwner = blobSyncEnabled() ? await acquireWriteLock() : null;
      await refreshDbFromBlobUnlocked();
      try {
        return await handler(...args);
      } finally {
        await persistDbUnlocked();
        if (lockOwner) await releaseWriteLock(lockOwner);
      }
    });
}
