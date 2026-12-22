import { NextResponse, type NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { deleteSession } from "@/lib/db";
import { clearSessionCookie, sessionTokenFromRequest } from "@/lib/http";

async function POSTImpl(req: NextRequest) {
  const token = sessionTokenFromRequest(req);
  if (token) deleteSession(token);
  return clearSessionCookie(NextResponse.json({ ok: true }), req);
}

export const POST = withDbWrite(POSTImpl);
