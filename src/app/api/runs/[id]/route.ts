import type { NextRequest } from "next/server";
import { getRunWithSteps } from "@/lib/db";
import { bad, json, sessionFromRequest, unauthorized } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const run = getRunWithSteps(id);
  if (!run || run.orgId !== session.org.id) return bad("Run not found.", 404);
  return json({ run });
}
