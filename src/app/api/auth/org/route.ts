import type { NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { createSession, switchSessionOrg } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized, withSessionCookie } from "@/lib/http";

async function POSTImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const body = await readJson(req);
  const orgId = String(body.orgId ?? "");
  if (!orgId) return bad("orgId is required.");
  const ok = switchSessionOrg(session.token, session.user.id, orgId);
  if (!ok) return bad("You are not a member of that workspace.", 403);
  const token = createSession(session.user.id, orgId);
  return withSessionCookie(json({ ok: true }), token, req);
}

export const POST = withDbWrite(POSTImpl);
