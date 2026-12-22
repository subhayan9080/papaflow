import { getStore } from "@netlify/blobs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, getDbFilePath, resetDbConnection } from "./db";

const STORE_NAME = "papaflow";
const DB_BLOB = "state/papaflow.db";
const KEY_BLOB = "state/secret.key";
const KEY_DIR = path.join(os.tmpdir(), "papaflow-data");
const KEY_FILE = path.join(KEY_DIR, "secret.key");

function isServerless(): boolean {
  return Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

function blobStore() {
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

export async function refreshDbFromBlob(): Promise<void> {
  if (!isServerless()) return;
  try {
    const store = blobStore();
    const data = await store.get(DB_BLOB, { type: "arrayBuffer" });
    if (data && data.byteLength > 0) {
      const remote = Buffer.from(data);
      const file = getDbFilePath();
      let local: Buffer | null = null;
      try {
        local = fs.readFileSync(file);
      } catch {
        local = null;
      }
      if (!local || !local.equals(remote)) {
        resetDbConnection();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, remote);
        for (const suffix of ["-wal", "-shm"]) fs.rmSync(file + suffix, { force: true });
      }
    }
    const keyData = await store.get(KEY_BLOB, { type: "arrayBuffer" });
    if (keyData && keyData.byteLength > 0) {
      fs.mkdirSync(KEY_DIR, { recursive: true });
      fs.writeFileSync(KEY_FILE, Buffer.from(keyData));
    }
  } catch (error) {
    console.error("[papaflow] failed to refresh database from Netlify Blobs", error);
  }
}

export async function persistDb(): Promise<void> {
  if (!isServerless()) return;
  try {
    const db = getDb();
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const store = blobStore();
    const data = fs.readFileSync(getDbFilePath());
    const dbBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    await store.set(DB_BLOB, dbBuffer);
    try {
      const key = fs.readFileSync(KEY_FILE);
      const keyBuffer = key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer;
      await store.set(KEY_BLOB, keyBuffer);
    } catch {
      /* no encryption key created yet */
    }
  } catch (error) {
    console.error("[papaflow] failed to persist database to Netlify Blobs", error);
  }
}

type Handler<Args extends unknown[]> = (...args: Args) => Promise<Response> | Response;

export function withDbRead<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return async (...args: Args) => {
    await refreshDbFromBlob();
    return handler(...args);
  };
}

export function withDbWrite<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return async (...args: Args) => {
    await refreshDbFromBlob();
    try {
      return await handler(...args);
    } finally {
      await persistDb();
    }
  };
}
