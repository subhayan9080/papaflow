import type { NextRequest } from "next/server";
import { withDbRead } from "@/lib/persistence";
import { listRuns } from "@/lib/db";
import { json, sessionFromRequest, unauthorized } from "@/lib/http";

async function GETImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const url = new URL(req.url);
  const workflowId = url.searchParams.get("workflowId") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? 50) || 50;
  const runs = listRuns(session.org.id, { workflowId, status, limit });
  return json({ runs });
}

export const GET = withDbRead(GETImpl);
