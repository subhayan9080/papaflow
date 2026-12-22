import type { NextRequest } from "next/server";
import { withDbRead, withDbWrite } from "@/lib/persistence";
import { countCredentials, createCredential, getOrg, listCredentials } from "@/lib/db";
import { bad, json, readJson, sessionFromRequest, unauthorized } from "@/lib/http";
import { credentialTypeDef } from "@/lib/node-catalog";
import { getPlan } from "@/lib/plans";

async function GETImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  return json({ credentials: listCredentials(session.org.id) });
}

async function POSTImpl(req: NextRequest) {
  const session = sessionFromRequest(req);
  if (!session) return unauthorized();
  const body = await readJson(req);
  const name = String(body.name ?? "").trim();
  const type = String(body.type ?? "");
  const def = credentialTypeDef(type);
  if (!def) return bad("Choose a supported connection type.");
  if (!name) return bad("Give this connection a name.");
  const org = getOrg(session.org.id)!;
  const plan = getPlan(org.plan);
  const used = countCredentials(org.id);
  if (used >= plan.credentialLimit) {
    return bad(`The ${plan.name} plan includes ${plan.credentialLimit} connections. Delete one or upgrade in Settings.`, 402);
  }
  const rawSecrets = body.secrets && typeof body.secrets === "object" ? (body.secrets as Record<string, unknown>) : {};
  const secret: Record<string, string> = {};
  for (const field of def.fields) {
    const value = String(rawSecrets[field.key] ?? "").trim();
    if (!value) return bad(`${field.label} is required for a ${def.label} connection.`);
    secret[field.key] = value;
  }
  const cred = createCredential({ orgId: org.id, name, type, secret });
  return json({ credential: cred }, 201);
}

export const GET = withDbRead(GETImpl);
export const POST = withDbWrite(POSTImpl);
