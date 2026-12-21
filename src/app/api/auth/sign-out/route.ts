import { NextResponse, type NextRequest } from "next/server";
import { deleteSession } from "@/lib/db";
import { clearSessionCookie, sessionTokenFromRequest } from "@/lib/http";

export async function POST(req: NextRequest) {
  const token = sessionTokenFromRequest(req);
  if (token) deleteSession(token);
  return clearSessionCookie(NextResponse.json({ ok: true }), req);
}
