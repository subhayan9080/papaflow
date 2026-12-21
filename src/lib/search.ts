import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getNodeDef } from "./node-catalog";
import { TEMPLATES, type WorkflowTemplate } from "./templates";
import type { WorkflowGraph, WorkflowStatus } from "./types";

export type SearchType = "workflow" | "template";

export interface SearchableWorkflow {
  id: string;
  orgId: string;
  name: string;
  description: string;
  graph: WorkflowGraph;
  status: WorkflowStatus;
  updatedAt: number;
}

export interface SearchResult {
  type: SearchType;
  id: string;
  title: string;
  snippet: string;
  score: number;
  status: string;
  category: string;
  updatedAt: number;
}

export interface SearchOptions {
  query: string;
  orgId: string;
  type: SearchType;
  status?: string;
  category?: string;
  limit?: number;
  cursor?: string | null;
  now?: number;
}

export interface SearchResponse {
  query: string;
  type: SearchType;
  results: SearchResult[];
  total: number;
  nextCursor: string | null;
}

interface SearchDoc {
  entityType: SearchType;
  entityId: string;
  orgId: string;
  title: string;
  body: string;
  tags: string;
  status: string;
  category: string;
  updatedAt: number;
  hash: string;
}

interface IndexedRow {
  entity_id: string;
  title: string;
  snippet: string;
  rank: number;
  status: string;
  category: string;
  updated_at: number;
}

interface Row {
  [key: string]: unknown;
}

const SYNONYMS: Record<string, string[]> = {
  email: ["mail", "gmail", "resend"],
  mail: ["email", "gmail", "resend"],
  crm: ["airtable", "notion", "pipeline"],
  chat: ["slack", "discord", "assistant"],
  alert: ["slack", "notification"],
  bug: ["issue", "github"],
  ticket: ["support", "triage"],
  invoice: ["refund", "finance", "approval"],
  brainstorm: ["assistant"],
};

const TITLE_WEIGHT = 8;
const BODY_WEIGHT = 2;
const TAGS_WEIGHT = 4;
const PUBLISHED_BOOST = 0.1;
const RECENCY_BOOST = 0.1;
const RECENCY_HALF_LIFE_DAYS = 14;

export function ensureSearchSchema(db: DatabaseSync) {
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
      entity_type UNINDEXED,
      entity_id UNINDEXED,
      org_id UNINDEXED,
      title,
      body,
      tags,
      status UNINDEXED,
      category UNINDEXED,
      updated_at UNINDEXED,
      content_hash UNINDEXED,
      tokenize = 'unicode61 remove_diacritics 2'
    );
    CREATE TABLE IF NOT EXISTS search_queries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id TEXT NOT NULL,
      query TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      result_count INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_search_queries_org ON search_queries(org_id, created_at DESC);
  `);
}

function hashDoc(parts: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function graphTerms(graph: WorkflowGraph): { nodeText: string; tags: string[] } {
  const tags = new Set<string>();
  const nodeText = graph.nodes
    .map((node) => {
      const def = getNodeDef(node.type);
      tags.add(node.type.replace(/\./g, " "));
      if (def) {
        tags.add(def.label);
        tags.add(def.category);
        if (def.app) tags.add(def.app);
      }
      return `${node.name} ${def?.label ?? ""} ${node.type.replace(/\./g, " ")}`;
    })
    .join(" ");
  return { nodeText, tags: Array.from(tags) };
}

function workflowDoc(wf: SearchableWorkflow): SearchDoc {
  const { nodeText, tags } = graphTerms(wf.graph);
  const tagList = [wf.status, ...tags].join(" ");
  const title = wf.name;
  const body = `${wf.description} ${nodeText}`.trim();
  return {
    entityType: "workflow",
    entityId: wf.id,
    orgId: wf.orgId,
    title,
    body,
    tags: tagList,
    status: wf.status,
    category: "",
    updatedAt: wf.updatedAt,
    hash: hashDoc([title, body, tagList, wf.status]),
  };
}

function templateDoc(tpl: WorkflowTemplate): SearchDoc {
  const { nodeText, tags } = graphTerms(tpl.graph);
  const status = tpl.featured ? "featured" : "template";
  const tagList = [tpl.category, status, ...tags].join(" ");
  const title = tpl.name;
  const body = `${tpl.description} ${nodeText}`.trim();
  return {
    entityType: "template",
    entityId: tpl.id,
    orgId: "*",
    title,
    body,
    tags: tagList,
    status,
    category: tpl.category,
    updatedAt: 0,
    hash: hashDoc([title, body, tagList, tpl.category]),
  };
}

function upsertDoc(db: DatabaseSync, doc: SearchDoc): boolean {
  const existing = db.prepare("SELECT content_hash FROM search_index WHERE entity_type = ? AND entity_id = ?").get(doc.entityType, doc.entityId) as Row | undefined;
  if (existing && existing.content_hash === doc.hash) return false;
  db.prepare("DELETE FROM search_index WHERE entity_type = ? AND entity_id = ?").run(doc.entityType, doc.entityId);
  db.prepare(
    "INSERT INTO search_index (entity_type, entity_id, org_id, title, body, tags, status, category, updated_at, content_hash) VALUES (?,?,?,?,?,?,?,?,?,?)",
  ).run(doc.entityType, doc.entityId, doc.orgId, doc.title, doc.body, doc.tags, doc.status, doc.category, doc.updatedAt, doc.hash);
  return true;
}

export function indexWorkflow(db: DatabaseSync, wf: SearchableWorkflow): boolean {
  ensureSearchSchema(db);
  return upsertDoc(db, workflowDoc(wf));
}

export function removeWorkflowFromIndex(db: DatabaseSync, workflowId: string) {
  ensureSearchSchema(db);
  db.prepare("DELETE FROM search_index WHERE entity_type = 'workflow' AND entity_id = ?").run(workflowId);
}

export function indexTemplates(db: DatabaseSync): number {
  ensureSearchSchema(db);
  let changed = 0;
  const liveIds = new Set(TEMPLATES.map((t) => t.id));
  for (const tpl of TEMPLATES) {
    if (upsertDoc(db, templateDoc(tpl))) changed += 1;
  }
  const stale = db.prepare("SELECT entity_id FROM search_index WHERE entity_type = 'template'").all() as Row[];
  for (const row of stale) {
    if (!liveIds.has(String(row.entity_id))) {
      db.prepare("DELETE FROM search_index WHERE entity_type = 'template' AND entity_id = ?").run(String(row.entity_id));
      changed += 1;
    }
  }
  return changed;
}

export function syncSearchIndex(db: DatabaseSync): number {
  ensureSearchSchema(db);
  let changed = indexTemplates(db);
  const hasWorkflows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'workflows'").get();
  if (!hasWorkflows) return changed;
  const rows = db.prepare("SELECT id, org_id, name, description, graph_json, status, updated_at FROM workflows").all() as Row[];
  const liveIds = new Set<string>();
  for (const row of rows) {
    const id = String(row.id);
    liveIds.add(id);
    const doc = workflowDoc({
      id,
      orgId: String(row.org_id),
      name: String(row.name),
      description: String(row.description ?? ""),
      graph: JSON.parse(String(row.graph_json)) as WorkflowGraph,
      status: String(row.status) as WorkflowStatus,
      updatedAt: Number(row.updated_at),
    });
    if (upsertDoc(db, doc)) changed += 1;
  }
  const indexed = db.prepare("SELECT entity_id FROM search_index WHERE entity_type = 'workflow'").all() as Row[];
  for (const row of indexed) {
    if (!liveIds.has(String(row.entity_id))) {
      db.prepare("DELETE FROM search_index WHERE entity_type = 'workflow' AND entity_id = ?").run(String(row.entity_id));
      changed += 1;
    }
  }
  return changed;
}

function tokenize(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/[\p{L}\p{N}]+/gu);
  if (!tokens) return [];
  return Array.from(new Set(tokens)).slice(0, 8).map((t) => t.slice(0, 40));
}

function buildMatch(tokens: string[], mode: "and" | "or"): string {
  return tokens
    .map((token) => {
      const alternatives = [token, ...(SYNONYMS[token] ?? [])].map((t) => `"${t}"*`);
      return `(${alternatives.join(" OR ")})`;
    })
    .join(mode === "and" ? " AND " : " OR ");
}

export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset })).toString("base64url");
}

export function decodeCursor(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as { offset?: unknown };
    const offset = Number(parsed.offset);
    return Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
  } catch {
    return 0;
  }
}

function runQuery(
  db: DatabaseSync,
  match: string,
  opts: { orgId: string; type: SearchType; status?: string; category?: string },
): { rows: IndexedRow[]; total: number } {
  const clauses = ["search_index MATCH ?", "entity_type = ?", "org_id = ?"];
  const params: (string | number)[] = [match, opts.type, opts.type === "template" ? "*" : opts.orgId];
  if (opts.status) {
    clauses.push("status = ?");
    params.push(opts.status);
  }
  if (opts.category) {
    clauses.push("category = ?");
    params.push(opts.category);
  }
  const where = clauses.join(" AND ");
  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM search_index WHERE ${where}`).get(...params) as Row;
  const rows = db
    .prepare(
      `SELECT entity_id, title, snippet(search_index, 4, '<mark>', '</mark>', '…', 14) AS snippet,
              bm25(search_index, 0, 0, 0, ${TITLE_WEIGHT}, ${BODY_WEIGHT}, ${TAGS_WEIGHT}, 0, 0, 0, 0) AS rank,
              status, category, updated_at
       FROM search_index WHERE ${where}
       ORDER BY rank LIMIT 500`,
    )
    .all(...params) as unknown as IndexedRow[];
  return { rows, total: Number(totalRow.c) };
}

export function searchDocuments(db: DatabaseSync, opts: SearchOptions): SearchResponse {
  syncSearchIndex(db);
  const type = opts.type;
  const limit = Math.min(50, Math.max(1, Math.floor(opts.limit ?? 20)));
  const offset = decodeCursor(opts.cursor);
  const normalizedQuery = opts.query.trim();
  const tokens = tokenize(normalizedQuery);
  const base = { orgId: opts.orgId, type, status: opts.status || undefined, category: opts.category || undefined };

  if (tokens.length === 0) {
    return { query: normalizedQuery, type, results: [], total: 0, nextCursor: null };
  }

  let { rows, total } = runQuery(db, buildMatch(tokens, "and"), base);
  if (rows.length === 0 && tokens.length > 1) {
    ({ rows, total } = runQuery(db, buildMatch(tokens, "or"), base));
  }

  const maxRank = rows.reduce((max, row) => Math.max(max, Math.abs(Number(row.rank))), 0) || 1;
  const now = opts.now ?? Date.now();
  const scored: SearchResult[] = rows.map((row) => {
    let score = Math.abs(Number(row.rank)) / maxRank;
    if (row.status === "published" || row.status === "featured") score += PUBLISHED_BOOST;
    const updatedAt = Number(row.updated_at);
    if (updatedAt > 0) {
      const ageDays = Math.max(0, (now - updatedAt) / 86_400_000);
      score += RECENCY_BOOST * Math.exp(-ageDays / RECENCY_HALF_LIFE_DAYS);
    }
    return {
      type,
      id: String(row.entity_id),
      title: String(row.title),
      snippet: String(row.snippet ?? ""),
      score: Number(score.toFixed(4)),
      status: String(row.status),
      category: String(row.category),
      updatedAt,
    };
  });

  scored.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
  const page = scored.slice(offset, offset + limit);

  db.prepare("INSERT INTO search_queries (org_id, query, entity_type, result_count, created_at) VALUES (?,?,?,?,?)").run(
    opts.orgId,
    normalizedQuery,
    type,
    total,
    now,
  );

  const nextOffset = offset + page.length;
  return {
    query: normalizedQuery,
    type,
    results: page,
    total,
    nextCursor: nextOffset < total ? encodeCursor(nextOffset) : null,
  };
}

export function listZeroResultQueries(db: DatabaseSync, orgId: string, limit = 20): { query: string; type: string; createdAt: number }[] {
  ensureSearchSchema(db);
  const rows = db
    .prepare(
      "SELECT query, entity_type, created_at FROM search_queries WHERE org_id = ? AND result_count = 0 ORDER BY created_at DESC LIMIT ?",
    )
    .all(orgId, limit) as Row[];
  return rows.map((row) => ({ query: String(row.query), type: String(row.entity_type), createdAt: Number(row.created_at) }));
}
