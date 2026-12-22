import type { NextRequest } from "next/server";
import { withDbRead } from "@/lib/persistence";
import { bad, json, sessionFromRequest, unauthorized } from "@/lib/http";
import { getDb } from "@/lib/db";
import { searchDocuments, type SearchType } from "@/lib/search";

export const dynamic = "force-dynamic";

async function GETImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();

  const params = req.nextUrl.searchParams;
  const query = (params.get("q") ?? "").trim().slice(0, 200);
  const rawType = params.get("type") ?? "workflow";
  if (rawType !== "workflow" && rawType !== "template") return bad("type must be workflow or template.");
  const type = rawType as SearchType;

  const limit = Math.min(50, Math.max(1, Math.floor(Number(params.get("limit") ?? 20) || 20)));
  const status = type === "workflow" ? params.get("status") ?? undefined : undefined;
  if (status && status !== "draft" && status !== "published") return bad("status must be draft or published.");
  const category = type === "template" ? params.get("category") ?? undefined : undefined;
  const cursor = params.get("cursor");

  const started = performance.now();
  const response = searchDocuments(getDb(), {
    query,
    orgId: session.org.id,
    type,
    status,
    category,
    limit,
    cursor,
  });
  const tookMs = Math.round((performance.now() - started) * 10) / 10;
  return json({ ...response, tookMs });
}

export const GET = withDbRead(GETImpl);
