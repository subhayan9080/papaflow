import { NextResponse, type NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { verifyPassword } from "@/lib/crypto";
import { createSession, findUserByEmail, listOrgsForUser } from "@/lib/db";
import { bad, readJson, withSessionCookie } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

async function POSTImpl(req: NextRequest) {
  const body = await readJson(req);
  const email = String(body.email ?? "").trim();
  const password = String(body.password ?? "");
  const limited = rateLimit(req, [
    { name: "sign-in-email", identifier: email.toLowerCase(), limit: 10, windowMs: 15 * 60_000 },
    { name: "sign-in-ip", limit: 30, windowMs: 15 * 60_000 },
  ]);
  if (limited) return limited;
  if (!email || !password) return bad("Email and password are required.");
  const user = findUserByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) return bad("That email and password do not match.", 401);
  const orgs = listOrgsForUser(user.id);
  if (!orgs.length) return bad("This account has no workspace.", 403);
  const token = createSession(user.id, orgs[0].id);
  return withSessionCookie(
    NextResponse.json({ ok: true, token, user: { id: user.id, name: user.name, email: user.email } }),
    token,
    req,
  );
}

export const POST = withDbWrite(POSTImpl);
