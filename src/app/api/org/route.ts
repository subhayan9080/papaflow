import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { getOrg, updateOrg } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { PLANS } from "@/lib/plans";
import type { PlanId } from "@/lib/types";

async function PATCHImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  if (session.role !== "owner") return bad("Only the workspace owner can change settings.", 403);
  const body = await readJson(req);
  let plan: PlanId | undefined;
  if (body.plan !== undefined) {
    if (process.env.NODE_ENV === "production") return bad("Plan changes are handled through billing.", 403);
    const found = PLANS.find((p) => p.id === body.plan);
    if (!found) return bad("Unknown plan.");
    plan = found.id;
  }
  let name: string | undefined;
  if (body.name !== undefined) {
    name = String(body.name).trim();
    if (name.length < 2 || name.length > 60) return bad("Workspace name must be between 2 and 60 characters.");
  }
  const org = updateOrg(session.org.id, { name, plan });
  return json({ org, plan: plan ? getOrg(session.org.id)?.plan : undefined });
}

export const PATCH = withDbWrite(PATCHImpl);
