import type { NextRequest } from "next/server";
import { withDbRead } from "@/lib/persistence";
import { getWorkflow, listRuns } from "@/lib/db";
import { bad, json, sessionFromRequest, unauthorized } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

async function GETImpl(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== session.org.id) return bad("Workflow not found.", 404);
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? 30) || 30;
  return json({ runs: listRuns(session.org.id, { workflowId: id, limit }) });
}

export const GET = withDbRead(GETImpl);
