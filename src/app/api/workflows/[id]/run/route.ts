import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { getOrg, getRunWithSteps, getWorkflow, usageThisMonth } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { triggerKindOf } from "@/lib/node-catalog";
import { checkRunQuota, planViolations, resolveTriggerNode, startRun } from "@/lib/runner";
import type { TriggerKind } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

function sampleDataFor(kind: TriggerKind, node: { config: Record<string, unknown> } | null): Record<string, unknown> {
  if (kind === "form") {
    let fields: { key: string; label?: string; type?: string }[] = [];
    try {
      fields = JSON.parse(String(node?.config.fields ?? "[]"));
    } catch {
      fields = [];
    }
    const data: Record<string, unknown> = {};
    for (const f of fields) {
      if (!f?.key) continue;
      if (f.type === "email") data[f.key] = "test@example.com";
      else if (f.type === "number") data[f.key] = 1200;
      else if (f.type === "textarea") data[f.key] = `Sample ${f.label ?? f.key} for this test run.`;
      else data[f.key] = `Test ${f.key}`;
    }
    return data;
  }
  if (kind === "chat") return { message: "Hello, what can you help with?" };
  if (kind === "schedule") return { scheduledAt: new Date().toISOString() };
  return { message: "Test webhook payload", amount: 1500, email: "test@example.com", name: "Test Contact" };
}

async function POSTImpl(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== session.org.id) return bad("Workflow not found.", 404);
  const body = await readJson(req);
  const org = getOrg(session.org.id)!;
  const quotaError = checkRunQuota(usageThisMonth(org.id), org.plan);
  if (quotaError) return bad(quotaError, 402);
  if (!wf.graph.nodes.length) return bad("This workflow has no nodes yet.");

  const requestedNodeId = typeof body.nodeId === "string" ? body.nodeId : undefined;
  const triggerNode =
    resolveTriggerNode(wf.graph, triggerKindOf(wf.graph.nodes.find((n) => n.id === requestedNodeId)?.type ?? "") as TriggerKind, requestedNodeId) ??
    wf.graph.nodes.find((n) => n.type === "trigger.manual") ??
    wf.graph.nodes.find((n) => n.type.startsWith("trigger.")) ??
    null;
  const kind = (triggerNode ? triggerKindOf(triggerNode.type) : "manual") as TriggerKind;
  const violations = planViolations(wf.graph, org.plan);
  if (violations.length) return bad(`${violations[0]} Upgrade in Settings › Plan.`, 402);

  const incoming = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : null;
  const data = kind === "manual" ? (incoming ?? {}) : (incoming ?? sampleDataFor(kind, triggerNode));
  try {
    const run = await startRun({ workflow: wf, plan: org.plan, trigger: kind, nodeId: triggerNode?.id ?? requestedNodeId, data });
    return json({ run: getRunWithSteps(run.id) });
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Run failed to start.", 500);
  }
}

export const POST = withDbWrite(POSTImpl);
