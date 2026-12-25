import type { NextRequest } from "next/server";
import { withDbRead } from "@/lib/persistence";
import { listCredentials } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { planAllows } from "@/lib/plans";
import { AssistantError, normalizeAssistantMessages, runAssistant } from "@/lib/assistant";

async function POSTImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  if (!planAllows(session.org.plan, "aiBuilder")) {
    return bad("The AI workflow builder is included with Pro and Scale. Upgrade in Settings › Plan to use it.", 402);
  }

  const body = await readJson(req);
  let turns;
  try {
    turns = normalizeAssistantMessages(body.messages);
  } catch (err) {
    if (err instanceof AssistantError) return bad(err.message, err.status);
    return bad("Describe the workflow you want to build.");
  }

  try {
    const credentials = listCredentials(session.org.id).map((c) => ({ type: c.type }));
    const result = await runAssistant(turns, { credentials, env: process.env });
    return json({ result });
  } catch (err) {
    if (err instanceof AssistantError) return bad(err.message, err.status);
    return bad(err instanceof Error ? err.message : "The assistant could not answer.", 500);
  }
}

export const POST = withDbRead(POSTImpl);
