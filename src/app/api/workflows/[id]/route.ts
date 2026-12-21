import type { NextRequest } from "next/server";
import { deleteWorkflow, getWorkflow, updateWorkflow } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { sanitizeGraph } from "@/lib/validate";
import type { WorkflowGraph } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== session.org.id) return bad("Workflow not found.", 404);
  return json({ workflow: wf });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== session.org.id) return bad("Workflow not found.", 404);
  const body = await readJson(req);
  let graph: WorkflowGraph | undefined;
  if (body.graph) {
    try {
      graph = sanitizeGraph(body.graph);
    } catch (err) {
      return bad(err instanceof Error ? err.message : "Invalid graph.");
    }
  }
  const updated = updateWorkflow(id, {
    name: body.name !== undefined ? String(body.name) : undefined,
    description: body.description !== undefined ? String(body.description) : undefined,
    graph,
  });
  return json({ workflow: updated });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const { id } = await ctx.params;
  const wf = getWorkflow(id);
  if (!wf || wf.orgId !== session.org.id) return bad("Workflow not found.", 404);
  deleteWorkflow(id);
  return json({ ok: true });
}
