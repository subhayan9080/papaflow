import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { getOrg, getRun, getRunWithSteps } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { resumeRun } from "@/lib/runner";

type Ctx = { params: Promise<{ id: string }> };

async function POSTImpl(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const run = getRun(id);
  if (!run || run.orgId !== session.org.id) return bad("Run not found.", 404);
  if (run.status !== "waiting") return bad("This run is not waiting for approval.");
  const body = await readJson(req);
  const nodeId = String(body.nodeId ?? "");
  const approved = body.approved === true;
  if (!nodeId) return bad("nodeId is required.");
  const org = getOrg(session.org.id)!;
  try {
    const updated = await resumeRun(id, nodeId, approved, org.plan);
    if (!updated) return bad("That approval step is no longer waiting.");
    return json({ run: getRunWithSteps(id) });
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Could not resume the run.", 400);
  }
}

export const POST = withDbWrite(POSTImpl);
