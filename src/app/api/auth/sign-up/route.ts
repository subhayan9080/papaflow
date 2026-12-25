import { NextResponse, type NextRequest } from "next/server";
import { withDbWrite } from "@/lib/persistence";
import { createSession, createUserWithOrg, findUserByEmail, getDb } from "@/lib/db";
import { bad, readJson, withSessionCookie } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

async function POSTImpl(req: NextRequest) {
  const limited = rateLimit(req, [{ name: "sign-up-ip", limit: 10, windowMs: 60 * 60_000 }]);
  if (limited) return limited;
  const body = await readJson(req);
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const orgName = String(body.orgName ?? "").trim();
  if (!name || !email || !password || !orgName) return bad("Name, email, password and company name are required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad("Enter a valid email address.");
  if (password.length < 8) return bad("Password must be at least 8 characters.");
  if (findUserByEmail(email)) return bad("An account with that email already exists. Sign in instead.", 409);
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  let account: { user: { id: string; name: string; email: string }; token: string };
  try {
    const { user, org } = createUserWithOrg({ name, email, password, orgName });
    const token = createSession(user.id, org.id);
    account = { user, token };
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return withSessionCookie(
    NextResponse.json({ ok: true, token: account.token, user: account.user }),
    account.token,
    req,
  );
}

export const POST = withDbWrite(POSTImpl);
