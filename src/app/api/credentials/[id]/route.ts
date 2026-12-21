import type { NextRequest } from "next/server";
import { deleteCredential } from "@/lib/db";
import { bad, json, sessionFromRequest, unauthorized } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const ok = deleteCredential(id, session.org.id);
  if (!ok) return bad("Connection not found.", 404);
  return json({ ok: true });
}
