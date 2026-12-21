import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { TEMPLATES, type WorkflowTemplate } from "./templates";
import {
  ensureSearchSchema,
  indexTemplates,
  indexWorkflow,
  listZeroResultQueries,
  removeWorkflowFromIndex,
  searchDocuments,
  type SearchableWorkflow,
  type SearchResult,
} from "./search";

const ORG = "org_test";

function template(id: string): WorkflowTemplate {
  return TEMPLATES.find((t) => t.id === id)!;
}

function demoWorkflows(): SearchableWorkflow[] {
  const intake = template("lead-intake");
  const now = Date.parse("2026-12-20T12:00:00Z");
  return [
    {
      id: "wf_intake",
      orgId: ORG,
      name: "Demo: Lead intake triage",
      description: "Scores demo requests and routes them by tier. Runs from its hosted form.",
      graph: { nodes: intake.graph.nodes.slice(0, 3), edges: [] },
      status: "published",
      updatedAt: now,
    },
    {
      id: "wf_digest",
      orgId: ORG,
      name: "Demo: Weekday standup digest",
      description: "Posts a digest every weekday at 9:00 UTC once you connect Slack.",
      graph: template("standup-digest").graph,
      status: "draft",
      updatedAt: now - 86_400_000,
    },
    {
      id: "wf_support",
      orgId: ORG,
      name: "Demo: AI support triage",
      description: "Webhook in, AI classification, GitHub issue or Notion page out. Connect credentials to activate.",
      graph: template("support-triage").graph,
      status: "draft",
      updatedAt: now - 2 * 86_400_000,
    },
    {
      id: "wf_chat",
      orgId: ORG,
      name: "Demo: AI chat assistant",
      description: "Hosted chat page backed by an AI agent. Publish to try it.",
      graph: template("ai-chat-assistant").graph,
      status: "draft",
      updatedAt: now - 3 * 86_400_000,
    },
  ];
}

function seed(db: DatabaseSync): SearchableWorkflow[] {
  ensureSearchSchema(db);
  indexTemplates(db);
  const workflows = demoWorkflows();
  for (const wf of workflows) indexWorkflow(db, wf);
  return workflows;
}

interface BaselineDoc {
  id: string;
  text: string;
}

function baselineDocs(workflows: SearchableWorkflow[]): BaselineDoc[] {
  const templates: BaselineDoc[] = TEMPLATES.map((t) => ({
    id: t.id,
    text: `${t.name} ${t.description} ${t.graph.nodes.map((n) => n.name).join(" ")}`.toLowerCase(),
  }));
  const wfDocs: BaselineDoc[] = workflows.map((w) => ({
    id: w.id,
    text: `${w.name} ${w.description} ${w.graph.nodes.map((n) => n.name).join(" ")}`.toLowerCase(),
  }));
  return [...templates, ...wfDocs];
}

function baselineRank(docs: BaselineDoc[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  return docs.filter((d) => d.text.includes(needle)).map((d) => d.id);
}

function recallAt(ids: string[], relevant: string[], k: number): number {
  const top = new Set(ids.slice(0, k));
  const hits = relevant.filter((id) => top.has(id)).length;
  return relevant.length ? hits / relevant.length : 0;
}

function ndcgAt(ids: string[], relevant: string[], k: number): number {
  const rel = new Set(relevant);
  const dcg = ids.slice(0, k).reduce((sum, id, i) => sum + (rel.has(id) ? 1 / Math.log2(i + 2) : 0), 0);
  const idealCount = Math.min(k, relevant.length);
  let idcg = 0;
  for (let i = 0; i < idealCount; i += 1) idcg += 1 / Math.log2(i + 2);
  return idcg ? dcg / idcg : 0;
}

const JUDGED_QUERIES: { query: string; relevant: string[] }[] = [
  { query: "lead form slack airtable", relevant: ["lead-intake"] },
  { query: "ticket github notion", relevant: ["support-triage", "wf_support"] },
  { query: "weekday digest schedule", relevant: ["standup-digest", "wf_digest"] },
  { query: "stripe onboarding email", relevant: ["customer-onboarding"] },
  { query: "refund approval manager", relevant: ["approval-refund"] },
  { query: "discord notion crm", relevant: ["notion-crm-sync"] },
  { query: "chat assistant visitor", relevant: ["ai-chat-assistant", "wf_chat"] },
  { query: "support ticket classify", relevant: ["support-triage", "wf_support"] },
  { query: "email lead", relevant: ["lead-intake", "customer-onboarding"] },
  { query: "refund", relevant: ["approval-refund"] },
  { query: "onboarding", relevant: ["customer-onboarding"] },
];

describe("search index", () => {
  it("is idempotent and incrementally updates changed workflow documents", () => {
    const db = new DatabaseSync(":memory:");
    const workflows = seed(db);
    const count = () => Number((db.prepare("SELECT COUNT(*) AS c FROM search_index").get() as { c: number }).c);
    expect(count()).toBe(TEMPLATES.length + workflows.length);
    expect(indexTemplates(db)).toBe(0);
    const unchanged = workflows[0];
    expect(indexWorkflow(db, unchanged)).toBe(false);
    expect(count()).toBe(TEMPLATES.length + workflows.length);

    expect(indexWorkflow(db, { ...unchanged, name: "Renamed billing escalation" })).toBe(true);
    expect(count()).toBe(TEMPLATES.length + workflows.length);
    const hits = searchDocuments(db, { query: "billing escalation", orgId: ORG, type: "workflow" });
    expect(hits.results.map((r) => r.id)).toEqual(["wf_intake"]);

    removeWorkflowFromIndex(db, "wf_intake");
    expect(count()).toBe(TEMPLATES.length + workflows.length - 1);
    expect(searchDocuments(db, { query: "billing escalation", orgId: ORG, type: "workflow" }).total).toBe(0);
  });

  it("returns ranked, filterable and cursor-paginated results scoped to the org", () => {
    const db = new DatabaseSync(":memory:");
    seed(db);

    const all = searchDocuments(db, { query: "demo", orgId: ORG, type: "workflow", limit: 10 });
    expect(all.results).toHaveLength(4);
    expect(all.results.map((r) => r.id)).toEqual(expect.arrayContaining(["wf_intake", "wf_digest", "wf_support", "wf_chat"]));
    expect(all.total).toBe(4);
    expect(all.results[0].status).toBe("published");

    const drafts = searchDocuments(db, { query: "demo", orgId: ORG, type: "workflow", status: "draft", limit: 10 });
    expect(drafts.results.every((r) => r.status === "draft")).toBe(true);
    expect(drafts.total).toBe(3);

    const sales = searchDocuments(db, { query: "email", orgId: ORG, type: "template", category: "Sales", limit: 10 });
    expect(sales.results.length).toBeGreaterThan(0);
    expect(sales.results.every((r) => r.category === "Sales")).toBe(true);

    const first = searchDocuments(db, { query: "demo", orgId: ORG, type: "workflow", limit: 2 });
    expect(first.results).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = searchDocuments(db, { query: "demo", orgId: ORG, type: "workflow", limit: 2, cursor: first.nextCursor });
    expect(second.results).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.results, ...second.results].map((r) => r.id);
    expect(new Set(ids).size).toBe(4);

    expect(searchDocuments(db, { query: "demo", orgId: "org_other", type: "workflow" }).total).toBe(0);
  });

  it("logs zero-result queries for later analysis", () => {
    const db = new DatabaseSync(":memory:");
    seed(db);
    const empty = searchDocuments(db, { query: "quantum flux capacitor", orgId: ORG, type: "workflow" });
    expect(empty.total).toBe(0);
    expect(empty.results).toEqual([]);
    const logged = listZeroResultQueries(db, ORG);
    expect(logged[0]).toMatchObject({ query: "quantum flux capacitor", type: "workflow" });
  });

  it("beats a substring baseline on a judged query set", () => {
    const db = new DatabaseSync(":memory:");
    const workflows = seed(db);
    const docs = baselineDocs(workflows);
    let baselineRecall = 0;
    let baselineNdcg = 0;
    let searchRecall = 0;
    let searchNdcg = 0;

    for (const { query, relevant } of JUDGED_QUERIES) {
      const before = baselineRank(docs, query);
      const after = searchDocuments(db, { query, orgId: ORG, type: "workflow", limit: 10 });
      const templateAfter = searchDocuments(db, { query, orgId: ORG, type: "template", limit: 10 });
      const rankedIds: string[] = [];
      const allResults: SearchResult[] = [...after.results, ...templateAfter.results].sort((a, b) => b.score - a.score);
      rankedIds.push(...allResults.map((r) => r.id));

      baselineRecall += recallAt(before, relevant, 5);
      baselineNdcg += ndcgAt(before, relevant, 5);
      searchRecall += recallAt(rankedIds, relevant, 5);
      searchNdcg += ndcgAt(rankedIds, relevant, 5);
    }

    const n = JUDGED_QUERIES.length;
    const metrics = {
      queries: n,
      baseline: { recallAt5: Number((baselineRecall / n).toFixed(3)), ndcgAt5: Number((baselineNdcg / n).toFixed(3)) },
      search: { recallAt5: Number((searchRecall / n).toFixed(3)), ndcgAt5: Number((searchNdcg / n).toFixed(3)) },
    };
    console.log("Relevance judged set:", JSON.stringify(metrics));

    expect(metrics.search.recallAt5).toBeGreaterThan(metrics.baseline.recallAt5);
    expect(metrics.search.ndcgAt5).toBeGreaterThan(metrics.baseline.ndcgAt5);
    expect(metrics.search.recallAt5).toBeGreaterThanOrEqual(0.9);
    expect(metrics.search.ndcgAt5).toBeGreaterThanOrEqual(0.8);
  });
});
