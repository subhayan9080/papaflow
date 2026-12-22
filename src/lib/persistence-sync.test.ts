import { afterEach, expect, test, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const state = vi.hoisted(() => ({
  blobs: new Map<string, ArrayBuffer | string>(),
  strongThrows: false,
}));

function strongError() {
  return new Error(
    "Netlify Blobs has failed to perform a read using strong consistency because the environment has not been configured with a 'uncachedEdgeURL' property",
  );
}

vi.mock("@netlify/blobs", () => ({
  getStore: (options?: { consistency?: string }) => ({
    get: async (key: string) => {
      if (state.strongThrows && options?.consistency === "strong") throw strongError();
      return state.blobs.get(key) ?? null;
    },
    set: async (key: string, value: ArrayBuffer | string, setOptions?: { onlyIfNew?: boolean }) => {
      if (state.strongThrows && options?.consistency === "strong") throw strongError();
      if (setOptions?.onlyIfNew && state.blobs.has(key)) return { modified: false };
      state.blobs.set(key, value);
      return { modified: true };
    },
    delete: async (key: string) => {
      state.blobs.delete(key);
    },
  }),
}));

const dirs: string[] = [];
function instanceDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "papaflow-instance-"));
  dirs.push(dir);
  return path.join(dir, "papaflow.db");
}

afterEach(async () => {
  const db = await import("./db");
  db.resetDbConnection();
  delete process.env.NETLIFY;
  delete process.env.VERCEL;
  delete process.env.PAPAFLOW_DB_PATH;
  state.strongThrows = false;
  state.blobs.clear();
  vi.resetModules();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

async function bootInstance() {
  vi.resetModules();
  process.env.PAPAFLOW_DB_PATH = instanceDir();
  const db = await import("./db");
  const persistence = await import("./persistence");
  await persistence.refreshDbFromBlob();
  return { db, persistence };
}

test("data written on one serverless instance is visible on a fresh instance", async () => {
  process.env.NETLIFY = "true";

  const first = await bootInstance();
  const token = first.db.createSession("usr_demo", "org_demo");
  const wf = first.db.createWorkflow({ orgId: "org_demo", name: "Shared workflow", description: "sync check", graph: { nodes: [], edges: [] } });
  expect(wf.name).toBe("Shared workflow");
  await first.persistence.persistDb();

  const second = await bootInstance();
  expect(second.db.listWorkflows("org_demo").some((w) => w.id === wf.id)).toBe(true);
  expect(second.db.getSession(token)?.user.id).toBe("usr_demo");
});

test("sync falls back to eventual consistency when strong reads are unavailable", async () => {
  process.env.NETLIFY = "true";
  state.strongThrows = true;

  const first = await bootInstance();
  let wfId = "";
  const handler = first.persistence.withDbWrite(async () => {
    const wf = first.db.createWorkflow({ orgId: "org_demo", name: "Fallback workflow", description: "", graph: { nodes: [], edges: [] } });
    wfId = wf.id;
    return Response.json({ ok: true });
  });
  await handler();

  const second = await bootInstance();
  expect(second.db.listWorkflows("org_demo").some((w) => w.id === wfId)).toBe(true);
});

test("writes from a second instance keep earlier writes and release the lock", async () => {
  process.env.NETLIFY = "true";

  const first = await bootInstance();
  const firstWf = first.db.createWorkflow({ orgId: "org_demo", name: "First workflow", description: "", graph: { nodes: [], edges: [] } });
  await first.persistence.persistDb();

  const second = await bootInstance();
  let secondWfId = "";
  const handler = second.persistence.withDbWrite(async () => {
    const wf = second.db.createWorkflow({ orgId: "org_demo", name: "Second workflow", description: "", graph: { nodes: [], edges: [] } });
    secondWfId = wf.id;
    return Response.json({ ok: true });
  });
  await handler();
  expect(state.blobs.has("state/write.lock")).toBe(false);

  const third = await bootInstance();
  const ids = third.db.listWorkflows("org_demo").map((w) => w.id);
  expect(ids).toContain(firstWf.id);
  expect(ids).toContain(secondWfId);
});

test("on Vercel the database uses the writable temp directory and skips Netlify Blobs", async () => {
  process.env.VERCEL = "1";
  state.strongThrows = true;
  vi.resetModules();
  const db = await import("./db");
  const persistence = await import("./persistence");
  expect(db.getDbFilePath()).toBe(path.join(os.tmpdir(), "papaflow.db"));

  let wrote = false;
  const handler = persistence.withDbWrite(async () => {
    const wf = db.createWorkflow({ orgId: "org_demo", name: "Vercel workflow", description: "", graph: { nodes: [], edges: [] } });
    wrote = Boolean(wf.id);
    return Response.json({ ok: true });
  });
  const response = await handler();
  expect(response.status).toBe(200);
  expect(wrote).toBe(true);
  expect(state.blobs.size).toBe(0);
});

test("a session created on a Vercel instance opens the dashboard on a fresh instance", async () => {
  process.env.VERCEL = "1";
  const first = await bootInstance();
  const token = first.db.createSession("usr_demo", "org_demo");
  await first.persistence.persistDb();

  const second = await bootInstance();
  await second.persistence.refreshDbFromBlob();
  expect(second.db.getSession(token)?.user.id).toBe("usr_demo");
  expect(second.db.getSession(token)?.org.id).toBe("org_demo");
});

test("a stale write lock from a crashed instance is recovered", async () => {
  process.env.NETLIFY = "true";

  const instance = await bootInstance();
  state.blobs.set("state/write.lock", `${Date.now() - 60_000}:dead-instance`);
  const handler = instance.persistence.withDbWrite(async () => Response.json({ ok: true }));
  const response = await handler();
  expect(response.status).toBe(200);
  expect(state.blobs.has("state/write.lock")).toBe(false);
});
