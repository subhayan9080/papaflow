import type { NextRequest } from "next/server";
import { withDbRead } from "@/lib/persistence";
import { aiProviderName } from "@/lib/ai";
import { getOrg } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { planAllows } from "@/lib/plans";
import { planWorkflow } from "@/lib/planner";

async function POSTImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const org = getOrg(session.org.id)!;
  if (!planAllows(org.plan, "aiBuilder")) {
    return bad("The AI workflow builder is included with Pro and Scale. Upgrade in Settings › Plan to use it.", 402);
  }
  const body = await readJson(req);
  const prompt = String(body.prompt ?? "").trim();
  if (!prompt) return bad("Describe the workflow you want to build.");
  if (prompt.length > 1500) return bad("Keep the description under 1500 characters.");
  try {
    const result = await planWorkflow(prompt, { env: process.env });
    return json({ ...result, provider: aiProviderName(process.env) });
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Could not build a workflow.", 500);
  }
}

export const POST = withDbRead(POSTImpl);
