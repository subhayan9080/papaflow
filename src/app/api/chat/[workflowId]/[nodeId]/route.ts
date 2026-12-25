import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { getOrg, getRunWithSteps, getWorkflowByWebhook, usageThisMonth } from "@/lib/db";
import { bad, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { checkRunQuota, planViolations, startRun } from "@/lib/runner";
import type { TriggerKind } from "@/lib/types";

type Ctx = { params: Promise<{ workflowId: string; nodeId: string }> };

async function POSTImpl(req: NextRequest, ctx: Ctx) {
  const { workflowId, nodeId } = await ctx.params;
  const limited = rateLimit(req, [{ name: "chat-message", identifier: workflowId, limit: 20, windowMs: 60_000 }]);
  if (limited) return limited;
  const wf = getWorkflowByWebhook(workflowId);
  if (!wf || wf.status !== "published") return bad("This chat page is not published yet.", 404);
  const node = wf.graph.nodes.find((n) => n.id === nodeId && n.type === "trigger.chat");
  if (!node) return bad("Chat trigger not found.", 404);
  const body = await readJson(req);
  const message = String(body.message ?? "").trim();
  if (!message) return bad("Type a message first.");
  if (message.length > 2000) return bad("Keep messages under 2000 characters.");
  const org = getOrg(wf.orgId)!;
  const quota = checkRunQuota(usageThisMonth(org.id), org.plan);
  if (quota) return bad(quota, 429);
  const violations = planViolations(wf.graph, org.plan);
  if (violations.length) return bad(violations[0], 402);
  try {
    const run = await startRun({ workflow: wf, plan: org.plan, trigger: "chat" as TriggerKind, nodeId, data: { message } });
    const full = getRunWithSteps(run.id);
    let reply = "";
    if (full) {
      for (let i = full.steps.length - 1; i >= 0; i--) {
        const s = full.steps[i];
        if (s.status !== "success" || !s.output || typeof s.output !== "object") continue;
        const out = s.output as Record<string, unknown>;
        const candidate = out.reply ?? out.text ?? out.message;
        if (typeof candidate === "string" && candidate) {
          reply = candidate;
          break;
        }
      }
    }
    if (full?.status === "error") return bad(full.error ?? "The workflow failed.", 500);
    return json({ reply: reply || "Done.", runId: run.id, status: full?.status ?? run.status });
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Chat failed to start a run.", 500);
  }
}

export const POST = withDbWrite(POSTImpl);
