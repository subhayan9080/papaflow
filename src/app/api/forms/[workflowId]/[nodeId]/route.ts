import type { NextRequest } from "next/server";
import { withDbRead, withDbWrite } from "@/lib/persistence";
import { getOrg, getWorkflowByWebhook, usageThisMonth } from "@/lib/db";
import { bad, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { checkRunQuota, planViolations, startRun } from "@/lib/runner";
import type { TriggerKind } from "@/lib/types";

type Ctx = { params: Promise<{ workflowId: string; nodeId: string }> };

interface FormField {
  key: string;
  label?: string;
  type?: string;
}

function parseFields(raw: unknown): FormField[] {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((f) => f && typeof f === "object" && typeof (f as FormField).key === "string").slice(0, 20);
  } catch {
    return [];
  }
}

async function GETImpl(_req: NextRequest, ctx: Ctx) {
  const { workflowId, nodeId } = await ctx.params;
  const wf = getWorkflowByWebhook(workflowId);
  if (!wf || wf.status !== "published") return bad("This form is not published yet.", 404);
  const node = wf.graph.nodes.find((n) => n.id === nodeId && n.type === "trigger.form");
  if (!node) return bad("Form not found.", 404);
  return json({
    title: String(node.config.title ?? "Form"),
    description: String(node.config.description ?? ""),
    fields: parseFields(node.config.fields).map((f) => ({ key: f.key, label: f.label ?? f.key, type: f.type ?? "text" })),
  });
}

async function POSTImpl(req: NextRequest, ctx: Ctx) {
  const { workflowId, nodeId } = await ctx.params;
  const limited = rateLimit(req, [{ name: "form-submit", identifier: workflowId, limit: 30, windowMs: 5 * 60_000 }]);
  if (limited) return limited;
  const wf = getWorkflowByWebhook(workflowId);
  if (!wf || wf.status !== "published") return bad("This form is not published yet.", 404);
  const node = wf.graph.nodes.find((n) => n.id === nodeId && n.type === "trigger.form");
  if (!node) return bad("Form not found.", 404);
  const fields = parseFields(node.config.fields);
  const body = await readJson(req);
  const data: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = body[f.key];
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value === undefined || value === null || value === "") return bad(`${f.label ?? f.key} is required.`);
    if ((f.type ?? "text") === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) return bad(`${f.label ?? f.key} must be a valid email address.`);
    if ((f.type ?? "text") === "number" && Number.isNaN(Number(value))) return bad(`${f.label ?? f.key} must be a number.`);
    data[f.key] = (f.type ?? "text") === "number" ? Number(value) : value;
  }
  const org = getOrg(wf.orgId)!;
  const quota = checkRunQuota(usageThisMonth(org.id), org.plan);
  if (quota) return bad(quota, 429);
  const violations = planViolations(wf.graph, org.plan);
  if (violations.length) return bad(violations[0], 402);
  try {
    const run = await startRun({ workflow: wf, plan: org.plan, trigger: "form" as TriggerKind, nodeId, data });
    return json({ ok: true, runId: run.id, status: run.status });
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Submission failed to start a run.", 500);
  }
}

export const GET = withDbRead(GETImpl);
export const POST = withDbWrite(POSTImpl);
