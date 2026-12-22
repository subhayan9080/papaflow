import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { getOrg, getWorkflow, listSchedulesForWorkflow, publishWorkflow, unpublishWorkflow, updateWorkflow, validateCron } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { getPlan, planAllows } from "@/lib/plans";
import { planViolations } from "@/lib/runner";

type Ctx = { params: Promise<{ id: string }> };

async function POSTImpl(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== session.org.id) return bad("Workflow not found.", 404);
  const body = await readJson(req);
  const action = String(body.action ?? "publish");
  if (action === "unpublish") {
    const updated = unpublishWorkflow(id);
    return json({ workflow: updated, schedules: [] });
  }
  const org = getOrg(session.org.id)!;
  if (!wf.graph.nodes.length) return bad("Add at least one node before publishing.");
  const violations = planViolations(wf.graph, org.plan);
  if (violations.length) {
    return bad(`${violations[0]} Upgrade in Settings › Plan.`, 402);
  }
  for (const node of wf.graph.nodes) {
    if (node.type === "trigger.schedule") {
      if (!planAllows(org.plan, "schedules")) return bad("Schedule triggers need the Pro plan.", 402);
      const err = validateCron(String(node.config.cron ?? ""), String(node.config.timezone ?? "UTC"));
      if (err) return bad(`"${node.name}" has an invalid cron expression: ${err}.`);
    }
  }
  const updated = publishWorkflow(id);
  return json({ workflow: updated, schedules: listSchedulesForWorkflow(id), plan: getPlan(org.plan).id });
}

export const POST = withDbWrite(POSTImpl);
