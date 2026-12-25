import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { getOrg, getWorkflowByWebhook, usageThisMonth } from "@/lib/db";
import { bad, json, sessionFromRequest } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { checkRunQuota, planViolations, startRun } from "@/lib/runner";
import type { TriggerKind } from "@/lib/types";

type Ctx = { params: Promise<{ workflowId: string }> };

async function POSTImpl(req: NextRequest, ctx: Ctx) {
  const { workflowId } = await ctx.params;
  const wf = getWorkflowByWebhook(workflowId);
  if (!wf || wf.status !== "published") return bad("No published workflow has that webhook URL.", 404);
  const triggerNode = wf.graph.nodes.find((n) => n.type === "trigger.webhook");
  if (!triggerNode) return bad("This workflow has no webhook trigger.", 404);
  const secret = String(triggerNode.config.secret ?? "").trim();
  if (secret) {
    const provided = req.headers.get("x-webhook-secret") ?? "";
    if (provided !== secret) return bad("Invalid x-webhook-secret header.", 401);
  }
  const limited = rateLimit(req, [{ name: "webhook", identifier: workflowId, limit: 120, windowMs: 60_000 }]);
  if (limited) return limited;
  const org = getOrg(wf.orgId)!;
  const quota = checkRunQuota(usageThisMonth(org.id), org.plan);
  if (quota) return bad(quota, 429);
  const violations = planViolations(wf.graph, org.plan);
  if (violations.length) return bad(violations[0], 402);

  let data: Record<string, unknown> = {};
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const parsed = await req.json().catch(() => null);
    data = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...(parsed as Record<string, unknown>), query: Object.fromEntries(new URL(req.url).searchParams) } : { body: parsed };
  } else if (contentType.includes("form")) {
    const form = await req.formData().catch(() => null);
    if (form) data = Object.fromEntries(Array.from(form.entries()).map(([k, v]) => [k, typeof v === "string" ? v : v.name]));
  } else {
    const text = await req.text().catch(() => "");
    data = text ? { body: text } : {};
  }
  try {
    const run = await startRun({ workflow: wf, plan: org.plan, trigger: "webhook" as TriggerKind, nodeId: triggerNode.id, data });
    return json({ ok: true, runId: run.id, status: run.status }, 202);
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Run failed to start.", 500);
  }
}

export const POST = withDbWrite(POSTImpl);
