import { NextResponse, type NextRequest } from "next/server";
import { getSession, type SessionInfo } from "./db";

export const SESSION_COOKIE = "pf_session";
export const SESSION_HEADER = "x-pf-session";

function isHttps(req: NextRequest | undefined): boolean {
  if (!req) return false;
  return req.headers.get("x-forwarded-proto") === "https" || req.nextUrl.protocol === "https:";
}

function cookieOptions(req: NextRequest | undefined) {
  const https = isHttps(req);
  return {
    httpOnly: true,
    sameSite: (https ? "none" : "lax") as "none" | "lax",
    path: "/",
    secure: https,
  };
}

export function sessionTokenFromRequest(req: NextRequest): string | undefined {
  return req.cookies.get(SESSION_COOKIE)?.value || req.headers.get(SESSION_HEADER) || undefined;
}

export function sessionFromRequest(req: NextRequest): SessionInfo | null {
  return getSession(sessionTokenFromRequest(req));
}

export function unauthorized() {
  return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
}

export function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function withSessionCookie(res: NextResponse, token: string, req?: NextRequest) {
  res.cookies.set(SESSION_COOKIE, token, {
    ...cookieOptions(req),
    maxAge: 30 * 24 * 3600,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest) {
  res.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(req), maxAge: 0 });
  return res;
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
