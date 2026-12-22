import { cookies, headers } from "next/headers";
import { getSession, type SessionInfo } from "./db";
import { SESSION_COOKIE, SESSION_HEADER } from "./http";
import { refreshDbFromBlob } from "./persistence";

export async function getCurrentSession(): Promise<SessionInfo | null> {
  await refreshDbFromBlob();
  const store = await cookies();
  const hdrs = await headers();
  const token = store.get(SESSION_COOKIE)?.value || hdrs.get(SESSION_HEADER) || undefined;
  return getSession(token);
}
