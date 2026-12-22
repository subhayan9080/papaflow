import type { NextRequest } from "next/server";
import { withDbRead, withDbWrite } from "@/lib/persistence";
import { countWorkflows, createWorkflow, listWorkflows, getOrg } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { getPlan } from "@/lib/plans";
import { getTemplate } from "@/lib/templates";
import { sanitizeGraph } from "@/lib/validate";
import type { WorkflowGraph } from "@/lib/types";

async function GETImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  return json({ workflows: listWorkflows(session.org.id) });
}

async function POSTImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const body = await readJson(req);
  const org = getOrg(session.org.id)!;
  const plan = getPlan(org.plan);
  const used = countWorkflows(org.id);
  if (used >= plan.workflowLimit) {
    return bad(`The ${plan.name} plan includes ${plan.workflowLimit} workflows. Delete one or upgrade in Settings.`, 402);
  }
  let graph: WorkflowGraph = { nodes: [], edges: [] };
  let name = String(body.name ?? "").trim() || "Untitled workflow";
  let description = String(body.description ?? "");
  if (typeof body.templateId === "string" && body.templateId) {
    const tpl = getTemplate(body.templateId);
    if (!tpl) return bad("Template not found.", 404);
    graph = JSON.parse(JSON.stringify(tpl.graph));
    name = name === "Untitled workflow" ? tpl.name : name;
    description = description || tpl.description;
  } else if (body.graph) {
    try {
      graph = sanitizeGraph(body.graph);
    } catch (err) {
      return bad(err instanceof Error ? err.message : "Invalid graph.");
    }
  }
  const wf = createWorkflow({ orgId: org.id, name, description, graph, status: "draft" });
  return json({ workflow: wf }, 201);
}

export const GET = withDbRead(GETImpl);
export const POST = withDbWrite(POSTImpl);
