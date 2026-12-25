import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Cron } from "croner";
import { decryptSecret, encryptSecret, hashPassword, randomId } from "./crypto";
import type {
  Credential,
  Member,
  Org,
  PlanId,
  Run,
  RunStatus,
  RunStep,
  RunWithSteps,
  Schedule,
  TriggerKind,
  User,
  Workflow,
  WorkflowGraph,
  WorkflowStatus,
} from "./types";
import { TEMPLATES } from "./templates";
import { indexWorkflow, removeWorkflowFromIndex, syncSearchIndex } from "./search";

const DEMO_EMAIL = "demo@papaflow.local";

type Row = Record<string, any>;

let dbInstance: DatabaseSync | null = null;

function dbPath(): string {
  if (process.env.PAPAFLOW_DB_PATH) return process.env.PAPAFLOW_DB_PATH;
  // Serverless function bundles are read-only; only the OS temp dir is writable.
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL) {
    return path.join(os.tmpdir(), "papaflow.db");
  }
  return path.join(process.cwd(), ".data", "papaflow.db");
}

export function getDbFilePath(): string {
  return dbPath();
}

export function resetDbConnection() {
  const g = globalThis as unknown as { __papaflowDb?: DatabaseSync };
  if (dbInstance) {
    try { dbInstance.close(); } catch { /* already closed */ }
    dbInstance = null;
  }
  if (g.__papaflowDb) {
    try { g.__papaflowDb.close(); } catch { /* already closed */ }
    delete g.__papaflowDb;
  }
}

function open(): DatabaseSync {
  const file = dbPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  seed(db);
  syncSearchIndex(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    const g = globalThis as unknown as { __papaflowDb?: DatabaseSync };
    if (!g.__papaflowDb) g.__papaflowDb = open();
    dbInstance = g.__papaflowDb;
  }
  return dbInstance;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orgs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'starter',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memberships (
      user_id TEXT NOT NULL,
      org_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, org_id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      org_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS revoked_sessions (
      token TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workflows (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      graph_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      version INTEGER NOT NULL DEFAULT 1,
      webhook_id TEXT,
      published_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      workflow_id TEXT NOT NULL,
      workflow_name TEXT NOT NULL,
      workflow_version INTEGER NOT NULL,
      status TEXT NOT NULL,
      trigger TEXT NOT NULL,
      trigger_data TEXT NOT NULL DEFAULT '{}',
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      error TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_runs_org ON runs(org_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_workflow ON runs(workflow_id, started_at DESC);
    CREATE TABLE IF NOT EXISTS steps (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      node_name TEXT NOT NULL,
      node_type TEXT NOT NULL,
      status TEXT NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 1,
      seq INTEGER NOT NULL DEFAULT 0,
      branch TEXT,
      input_json TEXT,
      output_json TEXT,
      error TEXT,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      UNIQUE(run_id, node_id)
    );
    CREATE INDEX IF NOT EXISTS idx_steps_run ON steps(run_id, seq);
    CREATE TABLE IF NOT EXISTS credentials (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      secret_enc TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      org_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      cron TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      next_run_at INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      UNIQUE(workflow_id, node_id)
    );
  `);
}

function nextCronDate(expr: string, timezone: string, from = new Date()): number | null {
  try {
    const job = new Cron(expr, { timezone, paused: true });
    const next = job.nextRun(from);
    job.stop();
    return next ? next.getTime() : null;
  } catch {
    return null;
  }
}

function seed(db: DatabaseSync) {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM users").get() as Row;
  if (Number(existing.c) > 0) return;

  const now = Date.now();
  const userId = "usr_demo";
  const orgId = "org_demo";
  // The demo account is reached through the "Continue with demo workspace" button, so it gets an unguessable random password.
  db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?,?,?,?,?)").run(
    userId,
    DEMO_EMAIL,
    "Maya Chen",
    hashPassword(randomId("unused", 24)),
    now,
  );
  db.prepare("INSERT INTO orgs (id, name, slug, plan, created_at) VALUES (?,?,?,?,?)").run(orgId, "Northwind Ops", "northwind-ops", "pro", now);
  db.prepare("INSERT INTO memberships (user_id, org_id, role, created_at) VALUES (?,?,?,?)").run(userId, orgId, "owner", now);

  const insertWf = (id: string, name: string, description: string, graph: WorkflowGraph, status: WorkflowStatus, webhookId: string | null, version = 1) => {
    db.prepare(
      "INSERT INTO workflows (id, org_id, name, description, graph_json, status, version, webhook_id, published_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(id, orgId, name, description, JSON.stringify(graph), status, version, webhookId, status === "published" ? now : null, now, now);
    return id;
  };

  const intake = TEMPLATES.find((t) => t.id === "lead-intake")!;
  const digest = TEMPLATES.find((t) => t.id === "standup-digest")!;
  const triage = TEMPLATES.find((t) => t.id === "support-triage")!;
  const chat = TEMPLATES.find((t) => t.id === "ai-chat-assistant")!;

  // The seeded demo form workflow uses credential-free steps so a fresh workspace can run end to end.
  const demoGraph: WorkflowGraph = {
    nodes: [
      intake.graph.nodes[0],
      intake.graph.nodes[1],
      intake.graph.nodes[2],
      { id: "hotroute", type: "core.set", name: "Route: hot lead", position: { x: 800, y: 40 }, config: { json: '{\n  "route": "sales-priority",\n  "owner": "Enterprise team"\n}' } },
      { id: "warmroute", type: "core.set", name: "Route: nurture", position: { x: 800, y: 280 }, config: { json: '{\n  "route": "self-serve",\n  "owner": "Lifecycle team"\n}' } },
    ],
    edges: [
      { id: "form->score", source: "form", sourceHandle: null, target: "score", targetHandle: null },
      { id: "score->hot", source: "score", sourceHandle: null, target: "hot", targetHandle: null },
      { id: "hot->hotroute:true", source: "hot", sourceHandle: "true", target: "hotroute", targetHandle: null },
      { id: "hot->warmroute:false", source: "hot", sourceHandle: "false", target: "warmroute", targetHandle: null },
    ],
  };

  const wfIntake = insertWf("wf_demo_lead_intake", "Demo: Lead intake triage", "Scores demo requests and routes them by tier. Runs from its hosted form.", demoGraph, "published", "hook_demo_lead_intake");
  insertWf("wf_demo_standup", "Demo: Weekday standup digest", "Posts a digest every weekday at 9:00 UTC once you connect Slack.", digest.graph, "draft", null);
  insertWf("wf_demo_support", "Demo: AI support triage", "Webhook in, AI classification, GitHub issue or Notion page out. Connect credentials to activate.", triage.graph, "draft", null);
  insertWf("wf_demo_chat", "Demo: AI chat assistant", "Hosted chat page backed by an AI agent. Publish to try it.", chat.graph, "draft", null);

  // Synthetic run history so the dashboard has something to show on first load.
  const samplePayloads = [
    { name: "Priya Raman", email: "priya@acme.co", company: "Acme Logistics", budget: 4200, notes: "We want to automate invoice approvals across three warehouses." },
    { name: "Tom Becker", email: "tom@brightlabs.io", company: "Bright Labs", budget: 900, notes: "Newsletter signups." },
    { name: "Sofia Alvarez", email: "sofia@northstar.dev", company: "Northstar", budget: 7800, notes: "Route inbound demo requests to sales reps by region and budget." },
  ];
  samplePayloads.forEach((payload, i) => {
    const runId = `run_demo_${i}`;
    const started = now - (i + 1) * 36 * 60 * 1000 - i * 4200;
    const score = Math.round(Number(payload.budget) / 100) + (payload.notes.length > 40 ? 10 : 0);
    const hot = score > 50;
    db.prepare(
      "INSERT INTO runs (id, org_id, workflow_id, workflow_name, workflow_version, status, trigger, trigger_data, started_at, finished_at, error) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(runId, orgId, wfIntake, "Demo: Lead intake triage", 1, "success", "form", JSON.stringify(payload), started, started + 640, null);
    const steps: [string, string, string, unknown, unknown, string | null, number][] = [
      ["form", "Lead form", "trigger.form", payload, payload, null, 0],
      ["score", "Score lead", "core.code", payload, { ...payload, score, tier: hot ? "hot" : "warm" }, null, 120],
      ["hot", "Hot lead?", "core.if", { ...payload, score, tier: hot ? "hot" : "warm" }, { ...payload, score, tier: hot ? "hot" : "warm" }, hot ? "true" : "false", 260],
      [hot ? "hotroute" : "warmroute", hot ? "Route: hot lead" : "Route: nurture", "core.set", { ...payload, score }, hot ? { ...payload, score, route: "sales-priority", owner: "Enterprise team" } : { ...payload, score, route: "self-serve", owner: "Lifecycle team" }, null, 400],
      [hot ? "warmroute" : "hotroute", hot ? "Route: nurture" : "Route: hot lead", "core.set", null, null, null, 520],
    ];
    steps.forEach(([nodeId, nodeName, nodeType, input, output, branch, offset]) => {
      const skipped = input === null;
      db.prepare(
        "INSERT INTO steps (id, run_id, node_id, node_name, node_type, status, attempt, seq, branch, input_json, output_json, error, started_at, finished_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        `${runId}:${nodeId}`,
        runId,
        nodeId,
        nodeName,
        nodeType,
        skipped ? "skipped" : "success",
        skipped ? 0 : 1,
        steps.findIndex((s) => s[0] === nodeId),
        branch,
        skipped ? null : JSON.stringify(input),
        skipped ? null : JSON.stringify(output),
        null,
        started + offset,
        started + offset + 80,
      );
    });
  });
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || raw === "") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/* ---------- auth ---------- */

export function findUserByEmail(email: string): (User & { passwordHash: string }) | null {
  const row = getDb().prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email.trim()) as Row | undefined;
  if (!row) return null;
  return { id: row.id, email: row.email, name: row.name, createdAt: row.created_at, passwordHash: row.password_hash };
}

export function findUserById(id: string): User | null {
  const row = getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as Row | undefined;
  return row ? toUser(row) : null;
}

export function createUserWithOrg(input: { email: string; name: string; password: string; orgName: string }): { user: User; org: Org } {
  const db = getDb();
  const now = Date.now();
  const userId = randomId("usr");
  const orgId = randomId("org");
  const slug = input.orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
  db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?,?,?,?,?)").run(
    userId,
    input.email.trim().toLowerCase(),
    input.name.trim(),
    hashPassword(input.password),
    now,
  );
  db.prepare("INSERT INTO orgs (id, name, slug, plan, created_at) VALUES (?,?,?,?,?)").run(orgId, input.orgName.trim(), slug, "starter", now);
  db.prepare("INSERT INTO memberships (user_id, org_id, role, created_at) VALUES (?,?,?,?)").run(userId, orgId, "owner", now);
  return { user: toUser(db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as Row), org: toOrg(db.prepare("SELECT * FROM orgs WHERE id = ?").get(orgId) as Row) };
}

export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

let ephemeralSessionKey: Buffer | null = null;

function sessionSigningKey(): Buffer {
  const secret = process.env.PAPAFLOW_SESSION_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32) {
      throw new Error("PAPAFLOW_SESSION_SECRET must be set to at least 32 characters in production to sign sessions.");
    }
    return crypto.createHash("sha256").update(secret).digest();
  }
  if (secret) return crypto.createHash("sha256").update(secret).digest();
  if (!ephemeralSessionKey) ephemeralSessionKey = crypto.randomBytes(32);
  return ephemeralSessionKey;
}

function signSessionPayload(encoded: string): string {
  return crypto.createHmac("sha256", sessionSigningKey()).update(encoded).digest("base64url");
}

interface SignedSessionPayload {
  u: User;
  o: Org;
  r: string;
  e: number;
}

function encodeSessionToken(user: User, org: Org, role: string, expiresAt: number): string {
  const payload = Buffer.from(JSON.stringify({ u: user, o: org, r: role, e: expiresAt }), "utf8").toString("base64url");
  return `ses_${payload}.${signSessionPayload(payload)}`;
}

function decodeSessionToken(token: string): SignedSessionPayload | null {
  if (!token.startsWith("ses_")) return null;
  const rest = token.slice(4);
  const dot = rest.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = rest.slice(0, dot);
  const signature = rest.slice(dot + 1);
  const expected = signSessionPayload(payload);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SignedSessionPayload;
    if (!parsed || !parsed.u?.id || !parsed.o?.id || typeof parsed.e !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createSession(userId: string, orgId: string): string {
  const db = getDb();
  const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as Row | undefined;
  const orgRow = db.prepare("SELECT * FROM orgs WHERE id = ?").get(orgId) as Row | undefined;
  if (!userRow || !orgRow) throw new Error("Cannot create session for unknown user or workspace.");
  const member = db.prepare("SELECT role FROM memberships WHERE user_id = ? AND org_id = ?").get(userId, orgId) as Row | undefined;
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = encodeSessionToken(toUser(userRow), toOrg(orgRow), member?.role ?? "member", expiresAt);
  db.prepare("INSERT OR REPLACE INTO sessions (token, user_id, org_id, expires_at) VALUES (?,?,?,?)").run(token, userId, orgId, expiresAt);
  return token;
}

export function deleteSession(token: string) {
  const db = getDb();
  const row = db.prepare("SELECT expires_at FROM sessions WHERE token = ?").get(token) as Row | undefined;
  const expiresAt = Number(row?.expires_at ?? decodeSessionToken(token)?.e ?? Date.now() + SESSION_TTL_MS);
  db.prepare("INSERT OR REPLACE INTO revoked_sessions (token, expires_at) VALUES (?,?)").run(token, expiresAt);
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export interface SessionInfo {
  token: string;
  user: User;
  org: Org;
  role: string;
}

export function getSession(token: string | undefined | null): SessionInfo | null {
  if (!token) return null;
  const db = getDb();
  const revoked = db.prepare("SELECT 1 AS x FROM revoked_sessions WHERE token = ?").get(token) as Row | undefined;
  if (revoked) return null;
  const row = db.prepare("SELECT * FROM sessions WHERE token = ?").get(token) as Row | undefined;
  if (row) {
    if (Number(row.expires_at) < Date.now()) {
      deleteSession(token);
      return null;
    }
    const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(row.user_id) as Row | undefined;
    const orgRow = db.prepare("SELECT * FROM orgs WHERE id = ?").get(row.org_id) as Row | undefined;
    if (!userRow || !orgRow) return null;
    const member = db.prepare("SELECT role FROM memberships WHERE user_id = ? AND org_id = ?").get(row.user_id, row.org_id) as Row | undefined;
    return { token, user: toUser(userRow), org: toOrg(orgRow), role: member?.role ?? "member" };
  }
  // Serverless instances don't share their local SQLite file, so accept a valid
  // signed token issued by another instance and recreate the rows locally.
  const embedded = decodeSessionToken(token);
  if (!embedded || embedded.e < Date.now()) return null;
  db.prepare("INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at) VALUES (?,?,?,?,?)").run(
    embedded.u.id,
    embedded.u.email,
    embedded.u.name,
    "",
    embedded.u.createdAt ?? Date.now(),
  );
  db.prepare("INSERT OR IGNORE INTO orgs (id, name, slug, plan, created_at) VALUES (?,?,?,?,?)").run(
    embedded.o.id,
    embedded.o.name,
    embedded.o.slug,
    embedded.o.plan,
    embedded.o.createdAt ?? Date.now(),
  );
  db.prepare("INSERT OR IGNORE INTO memberships (user_id, org_id, role, created_at) VALUES (?,?,?,?)").run(embedded.u.id, embedded.o.id, embedded.r, Date.now());
  const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(embedded.u.id) as Row | undefined;
  const orgRow = db.prepare("SELECT * FROM orgs WHERE id = ?").get(embedded.o.id) as Row | undefined;
  if (!userRow || !orgRow) return null;
  return { token, user: toUser(userRow), org: toOrg(orgRow), role: embedded.r };
}

export function getDemoSession(): { user: User; org: Org } | null {
  const user = findUserByEmail(DEMO_EMAIL);
  if (!user) return null;
  const memberships = getDb().prepare("SELECT org_id FROM memberships WHERE user_id = ? ORDER BY created_at ASC").all(user.id) as Row[];
  if (!memberships.length) return null;
  const org = getOrg(memberships[0].org_id);
  if (!org) return null;
  return { user: toUser(user as unknown as Row), org };
}

export function switchSessionOrg(token: string, userId: string, orgId: string): boolean {
  const db = getDb();
  const member = db.prepare("SELECT 1 AS ok FROM memberships WHERE user_id = ? AND org_id = ?").get(userId, orgId) as Row | undefined;
  if (!member) return false;
  db.prepare("UPDATE sessions SET org_id = ? WHERE token = ?").run(orgId, token);
  return true;
}

export function listOrgsForUser(userId: string): Org[] {
  const rows = getDb()
    .prepare("SELECT o.* FROM orgs o JOIN memberships m ON m.org_id = o.id WHERE m.user_id = ? ORDER BY o.created_at ASC")
    .all(userId) as Row[];
  return rows.map(toOrg);
}

export function listMembers(orgId: string): Member[] {
  const rows = getDb()
    .prepare("SELECT m.user_id, m.role, m.created_at, u.email, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY m.created_at ASC")
    .all(orgId) as Row[];
  return rows.map((r) => ({ userId: r.user_id, email: r.email, name: r.name, role: r.role, createdAt: r.created_at }));
}

function toUser(row: Row): User {
  return { id: row.id, email: row.email, name: row.name, createdAt: row.created_at };
}

function toOrg(row: Row): Org {
  return { id: row.id, name: row.name, slug: row.slug, plan: row.plan as PlanId, createdAt: row.created_at };
}

export function getOrg(orgId: string): Org | null {
  const row = getDb().prepare("SELECT * FROM orgs WHERE id = ?").get(orgId) as Row | undefined;
  return row ? toOrg(row) : null;
}

export function updateOrg(orgId: string, patch: { name?: string; plan?: PlanId }): Org | null {
  const db = getDb();
  const org = getOrg(orgId);
  if (!org) return null;
  const name = patch.name?.trim() || org.name;
  const plan = patch.plan ?? org.plan;
  db.prepare("UPDATE orgs SET name = ?, plan = ? WHERE id = ?").run(name, plan, orgId);
  return getOrg(orgId);
}

/* ---------- workflows ---------- */

function toWorkflow(row: Row): Workflow {
  return {
    id: row.id,
    orgId: row.org_id,
    name: row.name,
    description: row.description ?? "",
    graph: parseJson<WorkflowGraph>(row.graph_json, { nodes: [], edges: [] }),
    status: row.status as WorkflowStatus,
    version: Number(row.version),
    webhookId: row.webhook_id ?? null,
    publishedAt: row.published_at ?? null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function listWorkflows(orgId: string): Workflow[] {
  const rows = getDb().prepare("SELECT * FROM workflows WHERE org_id = ? ORDER BY updated_at DESC").all(orgId) as Row[];
  return rows.map(toWorkflow);
}

export function countWorkflows(orgId: string): number {
  const row = getDb().prepare("SELECT COUNT(*) AS c FROM workflows WHERE org_id = ?").get(orgId) as Row;
  return Number(row.c);
}

export function getWorkflow(id: string): Workflow | null {
  const row = getDb().prepare("SELECT * FROM workflows WHERE id = ?").get(id) as Row | undefined;
  return row ? toWorkflow(row) : null;
}

export function getWorkflowByWebhook(webhookId: string): Workflow | null {
  const row = getDb().prepare("SELECT * FROM workflows WHERE webhook_id = ?").get(webhookId) as Row | undefined;
  return row ? toWorkflow(row) : null;
}

export function createWorkflow(input: { orgId: string; name: string; description?: string; graph: WorkflowGraph; status?: WorkflowStatus }): Workflow {
  const id = randomId("wf");
  const now = Date.now();
  const status = input.status ?? "draft";
  const webhookId = randomId("hook", 12);
  getDb()
    .prepare(
      "INSERT INTO workflows (id, org_id, name, description, graph_json, status, version, webhook_id, published_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(id, input.orgId, input.name, input.description ?? "", JSON.stringify(input.graph), status, 1, webhookId, status === "published" ? now : null, now, now);
  const wf = getWorkflow(id)!;
  indexWorkflow(getDb(), wf);
  if (wf.status === "published") syncSchedules(wf);
  return wf;
}

export function updateWorkflow(id: string, patch: { name?: string; description?: string; graph?: WorkflowGraph; status?: WorkflowStatus }): Workflow | null {
  const db = getDb();
  const wf = getWorkflow(id);
  if (!wf) return null;
  const name = patch.name?.trim() || wf.name;
  const description = patch.description !== undefined ? patch.description : wf.description;
  const graph = patch.graph ?? wf.graph;
  const status = patch.status ?? wf.status;
  const now = Date.now();
  db.prepare("UPDATE workflows SET name = ?, description = ?, graph_json = ?, status = ?, updated_at = ? WHERE id = ?").run(
    name,
    description,
    JSON.stringify(graph),
    status,
    now,
    id,
  );
  const updated = getWorkflow(id)!;
  indexWorkflow(db, updated);
  if (updated.status === "published") syncSchedules(updated);
  else disableSchedulesForWorkflow(id);
  return updated;
}

export function deleteWorkflow(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM schedules WHERE workflow_id = ?").run(id);
  db.prepare("DELETE FROM runs WHERE workflow_id = ?").run(id);
  db.prepare("DELETE FROM workflows WHERE id = ?").run(id);
  removeWorkflowFromIndex(db, id);
}

export function publishWorkflow(id: string): Workflow | null {
  const db = getDb();
  const wf = getWorkflow(id);
  if (!wf) return null;
  const now = Date.now();
  const webhookId = wf.webhookId ?? randomId("hook", 12);
  db.prepare("UPDATE workflows SET status = 'published', version = version + 1, webhook_id = ?, published_at = ?, updated_at = ? WHERE id = ?").run(
    webhookId,
    now,
    now,
    id,
  );
  const updated = getWorkflow(id)!;
  indexWorkflow(db, updated);
  syncSchedules(updated);
  return updated;
}

export function unpublishWorkflow(id: string): Workflow | null {
  const db = getDb();
  db.prepare("UPDATE workflows SET status = 'draft', updated_at = ? WHERE id = ?").run(Date.now(), id);
  disableSchedulesForWorkflow(id);
  const updated = getWorkflow(id);
  if (updated) indexWorkflow(db, updated);
  return updated;
}

export function duplicateWorkflow(id: string, orgId: string): Workflow | null {
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== orgId) return null;
  return createWorkflow({ orgId, name: `${wf.name} (copy)`, description: wf.description, graph: wf.graph, status: "draft" });
}

/* ---------- runs ---------- */

function toRun(row: Row): Run {
  return {
    id: row.id,
    orgId: row.org_id,
    workflowId: row.workflow_id,
    workflowName: row.workflow_name,
    workflowVersion: Number(row.workflow_version),
    status: row.status as RunStatus,
    trigger: row.trigger as TriggerKind,
    triggerData: parseJson<Record<string, unknown>>(row.trigger_data, {}),
    startedAt: Number(row.started_at),
    finishedAt: row.finished_at === null || row.finished_at === undefined ? null : Number(row.finished_at),
    error: row.error ?? null,
  };
}

function toStep(row: Row): RunStep {
  return {
    id: row.id,
    runId: row.run_id,
    nodeId: row.node_id,
    nodeName: row.node_name,
    nodeType: row.node_type,
    status: row.status,
    attempt: Number(row.attempt),
    seq: Number(row.seq),
    branch: row.branch ?? null,
    input: parseJson<unknown>(row.input_json, null),
    output: parseJson<unknown>(row.output_json, null),
    error: row.error ?? null,
    startedAt: Number(row.started_at),
    finishedAt: row.finished_at === null || row.finished_at === undefined ? null : Number(row.finished_at),
  };
}

export function createRun(input: {
  orgId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  trigger: TriggerKind;
  triggerData: Record<string, unknown>;
}): Run {
  const id = randomId("run");
  const now = Date.now();
  getDb()
    .prepare(
      "INSERT INTO runs (id, org_id, workflow_id, workflow_name, workflow_version, status, trigger, trigger_data, started_at, finished_at, error) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(id, input.orgId, input.workflowId, input.workflowName, input.workflowVersion, "running", input.trigger, JSON.stringify(input.triggerData ?? {}), now, null, null);
  return getRun(id)!;
}

export function updateRun(id: string, patch: { status: RunStatus; finishedAt?: number | null; error?: string | null }) {
  const db = getDb();
  const run = getRun(id);
  if (!run) return;
  db.prepare("UPDATE runs SET status = ?, finished_at = ?, error = ? WHERE id = ?").run(
    patch.status,
    patch.finishedAt === undefined ? run.finishedAt : (patch.finishedAt ?? null),
    patch.error === undefined ? run.error : patch.error,
    id,
  );
}

export function getRun(id: string): Run | null {
  const row = getDb().prepare("SELECT * FROM runs WHERE id = ?").get(id) as Row | undefined;
  return row ? toRun(row) : null;
}

export function listRuns(orgId: string, opts: { workflowId?: string; limit?: number; status?: string } = {}): Run[] {
  const db = getDb();
  const limit = Math.min(opts.limit ?? 50, 200);
  let rows: Row[];
  if (opts.workflowId && opts.status) {
    rows = db.prepare("SELECT * FROM runs WHERE org_id = ? AND workflow_id = ? AND status = ? ORDER BY started_at DESC LIMIT ?").all(orgId, opts.workflowId, opts.status, limit) as Row[];
  } else if (opts.workflowId) {
    rows = db.prepare("SELECT * FROM runs WHERE org_id = ? AND workflow_id = ? ORDER BY started_at DESC LIMIT ?").all(orgId, opts.workflowId, limit) as Row[];
  } else if (opts.status) {
    rows = db.prepare("SELECT * FROM runs WHERE org_id = ? AND status = ? ORDER BY started_at DESC LIMIT ?").all(orgId, opts.status, limit) as Row[];
  } else {
    rows = db.prepare("SELECT * FROM runs WHERE org_id = ? ORDER BY started_at DESC LIMIT ?").all(orgId, limit) as Row[];
  }
  return rows.map(toRun);
}

export function listSteps(runId: string): RunStep[] {
  const rows = getDb().prepare("SELECT * FROM steps WHERE run_id = ? ORDER BY seq ASC, started_at ASC").all(runId) as Row[];
  return rows.map(toStep);
}

export function getStep(runId: string, nodeId: string): RunStep | null {
  const row = getDb().prepare("SELECT * FROM steps WHERE run_id = ? AND node_id = ?").get(runId, nodeId) as Row | undefined;
  return row ? toStep(row) : null;
}

export function saveStep(step: RunStep) {
  getDb()
    .prepare(
      `INSERT INTO steps (id, run_id, node_id, node_name, node_type, status, attempt, seq, branch, input_json, output_json, error, started_at, finished_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(run_id, node_id) DO UPDATE SET
         node_name = excluded.node_name, node_type = excluded.node_type, status = excluded.status, attempt = excluded.attempt,
         seq = excluded.seq, branch = excluded.branch, input_json = excluded.input_json, output_json = excluded.output_json,
         error = excluded.error, started_at = excluded.started_at, finished_at = excluded.finished_at`,
    )
    .run(
      step.id,
      step.runId,
      step.nodeId,
      step.nodeName,
      step.nodeType,
      step.status,
      step.attempt,
      step.seq,
      step.branch,
      step.input === null || step.input === undefined ? null : JSON.stringify(step.input),
      step.output === null || step.output === undefined ? null : JSON.stringify(step.output),
      step.error,
      step.startedAt,
      step.finishedAt,
    );
}

export function getRunWithSteps(runId: string): RunWithSteps | null {
  const run = getRun(runId);
  if (!run) return null;
  return { ...run, steps: listSteps(runId), graph: getWorkflow(run.workflowId)?.graph ?? null };
}

export function usageThisMonth(orgId: string): number {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const row = getDb().prepare("SELECT COUNT(*) AS c FROM runs WHERE org_id = ? AND started_at >= ?").get(orgId, start.getTime()) as Row;
  return Number(row.c);
}

export function runStats(orgId: string): { total: number; success: number; error: number; waiting: number; successRate: number; avgDurationMs: number } {
  const since = Date.now() - 30 * 24 * 3600 * 1000;
  const rows = getDb().prepare("SELECT status, started_at, finished_at FROM runs WHERE org_id = ? AND started_at >= ?").all(orgId, since) as Row[];
  const done = rows.filter((r) => r.status === "success" || r.status === "error" || r.status === "cancelled");
  const success = rows.filter((r) => r.status === "success").length;
  const durations = done.filter((r) => r.finished_at).map((r) => Number(r.finished_at) - Number(r.started_at));
  return {
    total: rows.length,
    success,
    error: rows.filter((r) => r.status === "error").length,
    waiting: rows.filter((r) => r.status === "waiting").length,
    successRate: done.length ? Math.round((success / done.length) * 100) : 0,
    avgDurationMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0,
  };
}

/* ---------- credentials ---------- */

export function listCredentials(orgId: string): Credential[] {
  const rows = getDb().prepare("SELECT id, org_id, name, type, created_at FROM credentials WHERE org_id = ? ORDER BY created_at DESC").all(orgId) as Row[];
  return rows.map((r) => ({ id: r.id, orgId: r.org_id, name: r.name, type: r.type, createdAt: Number(r.created_at) }));
}

export function countCredentials(orgId: string): number {
  const row = getDb().prepare("SELECT COUNT(*) AS c FROM credentials WHERE org_id = ?").get(orgId) as Row;
  return Number(row.c);
}

export function createCredential(input: { orgId: string; name: string; type: string; secret: Record<string, string> }): Credential {
  const id = randomId("cred");
  const now = Date.now();
  getDb()
    .prepare("INSERT INTO credentials (id, org_id, name, type, secret_enc, created_at) VALUES (?,?,?,?,?,?)")
    .run(id, input.orgId, input.name, input.type, encryptSecret(JSON.stringify(input.secret)), now);
  return { id, orgId: input.orgId, name: input.name, type: input.type, createdAt: now };
}

export function getSecretForCredential(credentialId: string): string | null {
  const row = getDb().prepare("SELECT secret_enc, org_id FROM credentials WHERE id = ?").get(credentialId) as Row | undefined;
  if (!row) return null;
  return decryptSecret(row.secret_enc);
}

export function deleteCredential(id: string, orgId: string): boolean {
  const res = getDb().prepare("DELETE FROM credentials WHERE id = ? AND org_id = ?").run(id, orgId);
  return Number(res.changes) > 0;
}

/* ---------- schedules ---------- */

function toSchedule(row: Row): Schedule {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    orgId: row.org_id,
    nodeId: row.node_id,
    cron: row.cron,
    timezone: row.timezone,
    nextRunAt: Number(row.next_run_at),
    enabled: Boolean(row.enabled),
  };
}

export function disableSchedulesForWorkflow(workflowId: string) {
  getDb().prepare("DELETE FROM schedules WHERE workflow_id = ?").run(workflowId);
}

export function syncSchedules(workflow: Workflow) {
  const db = getDb();
  db.prepare("DELETE FROM schedules WHERE workflow_id = ?").run(workflow.id);
  if (workflow.status !== "published") return;
  for (const node of workflow.graph.nodes) {
    if (node.type !== "trigger.schedule") continue;
    const expr = String(node.config.cron ?? "").trim();
    const timezone = String(node.config.timezone ?? "UTC");
    const next = nextCronDate(expr, timezone);
    if (!next) continue;
    db.prepare("INSERT INTO schedules (id, workflow_id, org_id, node_id, cron, timezone, next_run_at, enabled) VALUES (?,?,?,?,?,?,?,1)").run(
      randomId("sch"),
      workflow.id,
      workflow.orgId,
      node.id,
      expr,
      timezone,
      next,
    );
  }
}

export function listSchedulesForWorkflow(workflowId: string): Schedule[] {
  const rows = getDb().prepare("SELECT * FROM schedules WHERE workflow_id = ?").all(workflowId) as Row[];
  return rows.map(toSchedule);
}

export function claimDueSchedules(now = Date.now()): Schedule[] {
  const db = getDb();
  const due = (db.prepare("SELECT * FROM schedules WHERE enabled = 1 AND next_run_at <= ?").all(now) as Row[]).map(toSchedule);
  for (const s of due) {
    const next = nextCronDate(s.cron, s.timezone, new Date(now));
    if (next) db.prepare("UPDATE schedules SET next_run_at = ? WHERE id = ?").run(next, s.id);
    else db.prepare("DELETE FROM schedules WHERE id = ?").run(s.id);
  }
  return due;
}

export function validateCron(expr: string, timezone: string): string | null {
  try {
    const job = new Cron(expr, { timezone, paused: true });
    job.nextRun();
    job.stop();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid cron expression";
  }
}

export function nextRunFor(expr: string, timezone: string): number | null {
  return nextCronDate(expr, timezone);
}
