import { NextResponse, type NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { createSession, getDemoSession } from "@/lib/db";
import { bad, withSessionCookie } from "@/lib/http";

async function POSTImpl(req?: NextRequest) {
  const demo = getDemoSession();
  if (!demo) return bad("The demo workspace is not available.", 500);
  const token = createSession(demo.user.id, demo.org.id);
  return withSessionCookie(
    NextResponse.json({ ok: true, token, user: { id: demo.user.id, name: demo.user.name, email: demo.user.email } }),
    token,
    req,
  );
}

export const POST = withDbWrite(POSTImpl);
