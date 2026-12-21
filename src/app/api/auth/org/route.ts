import type { NextRequest } from "next/server";
import { switchSessionOrg } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";

export async function POST(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const body = await readJson(req);
  const orgId = String(body.orgId ?? "");
  if (!orgId) return bad("orgId is required.");
  const ok = switchSessionOrg(session.token, session.user.id, orgId);
  if (!ok) return bad("You are not a member of that workspace.", 403);
  return json({ ok: true });
}
