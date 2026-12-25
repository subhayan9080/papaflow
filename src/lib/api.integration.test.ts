import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { beforeEach } from "vitest";
import { NextRequest } from "next/server";
import * as signUpRoute from "@/app/api/auth/sign-up/route";
import * as signInRoute from "@/app/api/auth/sign-in/route";
import * as signOutRoute from "@/app/api/auth/sign-out/route";
import * as demoRoute from "@/app/api/auth/demo/route";
import * as workflowsRoute from "@/app/api/workflows/route";
import * as workflowRoute from "@/app/api/workflows/[id]/route";
import * as publishRoute from "@/app/api/workflows/[id]/publish/route";
import * as runRoute from "@/app/api/workflows/[id]/run/route";
import * as runDetailRoute from "@/app/api/runs/[id]/route";
import * as approveRoute from "@/app/api/runs/[id]/approve/route";
import * as hooksRoute from "@/app/api/hooks/[workflowId]/route";
import * as formsRoute from "@/app/api/forms/[workflowId]/[nodeId]/route";
import * as chatRoute from "@/app/api/chat/[workflowId]/[nodeId]/route";
import * as aiBuildRoute from "@/app/api/ai/build/route";
import * as credentialsRoute from "@/app/api/credentials/route";
import * as credentialRoute from "@/app/api/credentials/[id]/route";
import * as searchRoute from "@/app/api/search/route";
import * as orgRoute from "@/app/api/org/route";
import * as authOrgRoute from "@/app/api/auth/org/route";
import { checkRunQuota } from "./runner";
import { createSession, getDb, getSession } from "./db";
import { resetRateLimits } from "./rate-limit";

function setNodeEnv(value: string | undefined) {
  const env = process.env as Record<string, string | undefined>;
  if (value === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = value;
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "papaflow-api-test-"));
process.env.PAPAFLOW_DB_PATH = path.join(tmpDir, "test.db");
process.env.PAPAFLOW_DATA_DIR = tmpDir;
for (const key of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY"]) delete process.env[key];

function request(
  url: string,
  init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
): NextRequest {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.cookie) headers.cookie = `pf_session=${init.cookie}`;
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["content-type"] ??= "application/json";
    body = JSON.stringify(init.body);
  }
  return new NextRequest(`http://localhost${url}`, { method: init.method ?? "GET", headers, body });
}

function params<T extends Record<string, string>>(p: T) {
  return { params: Promise.resolve(p) };
}

function sessionCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const match = /pf_session=([^;]*)/.exec(header);
  return match?.[1] ?? "";
}

async function jsonBody(res: Response): Promise<any> {
  return res.json();
}

let userSeq = 0;
function nextEmail(prefix = "qa") {
  userSeq += 1;
  return `${prefix}${userSeq}@example.test`;
}

async function newWorkspace(): Promise<{ cookie: string; email: string }> {
  const email = nextEmail();
  const res = await signUpRoute.POST(
    request("/api/auth/sign-up", {
      method: "POST",
      body: { name: "QA Tester", email, password: "correct-horse-battery", orgName: `QA Org ${userSeq}` },
    }),
  );
  expect(res.status).toBe(200);
  const cookie = sessionCookie(res);
  expect(cookie).not.toBe("");
  return { cookie, email };
}

async function createWorkflow(cookie: string, body: Record<string, unknown>) {
  const res = await workflowsRoute.POST(request("/api/workflows", { method: "POST", body, cookie }));
  return { res, data: await jsonBody(res) };
}

async function publish(cookie: string, id: string, action = "publish") {
  const res = await publishRoute.POST(request(`/api/workflows/${id}/publish`, { method: "POST", body: { action }, cookie }), params({ id }));
  return { res, data: await jsonBody(res) };
}

const approvalGraph = {
  nodes: [
    { id: "manual", type: "trigger.manual", name: "Manual trigger", position: { x: 0, y: 100 }, config: { sample: '{"message":"qa order","amount":250}' } },
    { id: "code", type: "core.code", name: "Code", position: { x: 260, y: 100 }, config: { code: "return { ...$json, upper: String($json.message).toUpperCase(), doubled: Number($json.amount) * 2 };" } },
    { id: "approve", type: "core.approval", name: "Approval", position: { x: 520, y: 100 }, config: { message: "Approve {{ $json.upper }}?", notifySlack: "", channel: "" } },
    { id: "done", type: "core.set", name: "Set fields", position: { x: 780, y: 100 }, config: { json: '{"approvedFlow": true, "amount": "{{ $json.doubled }}", "label": "{{ $json.upper }}"}' } },
  ],
  edges: [
    { source: "manual", target: "code" },
    { source: "code", target: "approve" },
    { source: "approve", target: "done", sourceHandle: "approved" },
  ],
};

beforeEach(() => {
  resetRateLimits();
});

afterAll(async () => {
  try {
    getDb().close();
  } catch {
    // Database already closed.
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("auth and sessions", () => {
  it("rejects unauthenticated access to protected endpoints", async () => {
    expect((await workflowsRoute.GET(request("/api/workflows"))).status).toBe(401);
    expect((await searchRoute.GET(request("/api/search?q=lead"))).status).toBe(401);
    expect((await credentialsRoute.GET(request("/api/credentials"))).status).toBe(401);
    expect((await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "Nope" } }))).status).toBe(401);
    expect((await aiBuildRoute.POST(request("/api/ai/build", { method: "POST", body: { prompt: "x" } }))).status).toBe(401);
  });

  it("validates sign-up input and rejects duplicate accounts", async () => {
    const weak = await signUpRoute.POST(
      request("/api/auth/sign-up", {
        method: "POST",
        body: { name: "A", email: "weak@example.test", password: "short7!", orgName: "Acme" },
      }),
    );
    expect(weak.status).toBe(400);
    expect((await jsonBody(weak)).error).toBe("Password must be at least 8 characters.");

    const badEmail = await signUpRoute.POST(
      request("/api/auth/sign-up", {
        method: "POST",
        body: { name: "A", email: "not-an-email", password: "correct-horse-battery", orgName: "Acme" },
      }),
    );
    expect(badEmail.status).toBe(400);
    expect((await jsonBody(badEmail)).error).toBe("Enter a valid email address.");

    const missingOrg = await signUpRoute.POST(
      request("/api/auth/sign-up", {
        method: "POST",
        body: { name: "A", email: "noorg@example.test", password: "correct-horse-battery", orgName: "" },
      }),
    );
    expect(missingOrg.status).toBe(400);

    const email = nextEmail("dup");
    const first = await signUpRoute.POST(
      request("/api/auth/sign-up", {
        method: "POST",
        body: { name: "A", email, password: "correct-horse-battery", orgName: "Acme" },
      }),
    );
    expect(first.status).toBe(200);
    const dup = await signUpRoute.POST(
      request("/api/auth/sign-up", {
        method: "POST",
        body: { name: "B", email, password: "correct-horse-battery", orgName: "Acme 2" },
      }),
    );
    expect(dup.status).toBe(409);
    expect((await jsonBody(dup)).error).toMatch(/already exists/i);
  });

  it("signs in, rejects wrong passwords and revokes sessions on sign-out", async () => {
    const { email, cookie } = await newWorkspace();

    const wrong = await signInRoute.POST(request("/api/auth/sign-in", { method: "POST", body: { email, password: "wrong-password" } }));
    expect(wrong.status).toBe(401);
    expect((await jsonBody(wrong)).error).toBe("That email and password do not match.");

    const ok = await signInRoute.POST(request("/api/auth/sign-in", { method: "POST", body: { email, password: "correct-horse-battery" } }));
    expect(ok.status).toBe(200);
    const freshCookie = sessionCookie(ok);
    expect(freshCookie).not.toBe("");
    expect((await workflowsRoute.GET(request("/api/workflows", { cookie: freshCookie }))).status).toBe(200);

    const out = await signOutRoute.POST(request("/api/auth/sign-out", { method: "POST", cookie: freshCookie }));
    expect(out.status).toBe(200);
    expect((await workflowsRoute.GET(request("/api/workflows", { cookie: freshCookie }))).status).toBe(401);
    expect((await workflowsRoute.GET(request("/api/workflows", { cookie }))).status).toBe(200);
  });

  it("switches the active workspace for the side panel org switcher", async () => {
    const first = await newWorkspace();
    const second = await newWorkspace();
    const firstSession = getSession(first.cookie);
    const secondSession = getSession(second.cookie);
    expect(firstSession).not.toBeNull();
    expect(secondSession).not.toBeNull();
    const userId = firstSession!.user.id;
    const targetOrgId = secondSession!.org.id;

    const unauthenticated = await authOrgRoute.POST(
      request("/api/auth/org", { method: "POST", body: { orgId: targetOrgId } }),
    );
    expect(unauthenticated.status).toBe(401);

    const missing = await authOrgRoute.POST(request("/api/auth/org", { method: "POST", body: {}, cookie: first.cookie }));
    expect(missing.status).toBe(400);
    expect((await jsonBody(missing)).error).toBe("orgId is required.");

    const nonMember = await authOrgRoute.POST(
      request("/api/auth/org", { method: "POST", body: { orgId: targetOrgId }, cookie: first.cookie }),
    );
    expect(nonMember.status).toBe(403);
    expect((await jsonBody(nonMember)).error).toBe("You are not a member of that workspace.");
    expect(getSession(first.cookie)?.org.id).toBe(firstSession!.org.id);

    getDb()
      .prepare("INSERT INTO memberships (user_id, org_id, role, created_at) VALUES (?,?,?,?)")
      .run(userId, targetOrgId, "member", Date.now());

    const switched = await authOrgRoute.POST(
      request("/api/auth/org", { method: "POST", body: { orgId: targetOrgId }, cookie: first.cookie }),
    );
    expect(switched.status).toBe(200);
    expect((await jsonBody(switched)).ok).toBe(true);
    const switchedCookie = sessionCookie(switched);
    expect(switchedCookie).not.toBe("");
    expect(getSession(switchedCookie)?.org.id).toBe(targetOrgId);
    expect((await workflowsRoute.GET(request("/api/workflows", { cookie: switchedCookie }))).status).toBe(200);
  });

  it("rate limits repeated sign-in attempts with 429 and Retry-After", async () => {
    const previousVercel = process.env.VERCEL;
    process.env.VERCEL = "1";
    try {
      const { email } = await newWorkspace();
      const headers = { "x-vercel-forwarded-for": "203.0.113.50" };
      for (let attempt = 0; attempt < 10; attempt++) {
        const wrong = await signInRoute.POST(
          request("/api/auth/sign-in", { method: "POST", body: { email, password: "wrong-password" }, headers }),
        );
        expect(wrong.status).toBe(401);
      }
      const blocked = await signInRoute.POST(
        request("/api/auth/sign-in", { method: "POST", body: { email, password: "correct-horse-battery" }, headers }),
      );
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      expect((await jsonBody(blocked)).error).toMatch(/too many requests/i);

      const otherEmail = await signInRoute.POST(
        request("/api/auth/sign-in", { method: "POST", body: { email: nextEmail("other"), password: "wrong-password" }, headers }),
      );
      expect(otherEmail.status).toBe(401);
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
    }
  });

  it("opens the seeded demo workspace and runs its published form workflow end to end", async () => {
    const demo = await demoRoute.POST();
    expect(demo.status).toBe(200);
    const cookie = sessionCookie(demo);
    expect(cookie).not.toBe("");

    const listRes = await workflowsRoute.GET(request("/api/workflows", { cookie }));
    const list = await jsonBody(listRes);
    const demoWf = list.workflows.find((w: any) => w.name === "Demo: Lead intake triage");
    expect(demoWf).toBeTruthy();
    expect(demoWf.status).toBe("published");
    expect(demoWf.webhookId).toBeTruthy();

    const formRes = await formsRoute.GET(request(`/api/forms/${demoWf.webhookId}/form`), params({ workflowId: demoWf.webhookId, nodeId: "form" }));
    expect(formRes.status).toBe(200);
    const form = await jsonBody(formRes);
    expect(form.title).toBe("Book a demo");
    expect(form.fields.map((f: any) => f.key)).toEqual(["name", "email", "company", "budget", "notes"]);

    const submitRes = await formsRoute.POST(
      request(`/api/forms/${demoWf.webhookId}/form`, {
        method: "POST",
        body: {
          name: "Priya Raman",
          email: "priya@acme.co",
          company: "Acme Logistics",
          budget: 4200,
          notes: "We want to automate invoice approvals across three warehouses.",
        },
      }),
      params({ workflowId: demoWf.webhookId, nodeId: "form" }),
    );
    expect(submitRes.status).toBe(200);
    const submitted = await jsonBody(submitRes);
    expect(submitted.ok).toBe(true);
    expect(submitted.status).toBe("success");

    const detailRes = await runDetailRoute.GET(request(`/api/runs/${submitted.runId}`, { cookie }), params({ id: submitted.runId }));
    expect(detailRes.status).toBe(200);
    const detail = await jsonBody(detailRes);
    const scoreStep = detail.run.steps.find((s: any) => s.nodeId === "score");
    const hotStep = detail.run.steps.find((s: any) => s.nodeId === "hot");
    expect(scoreStep.output.tier).toBe("hot");
    expect(hotStep.branch).toBe("true");
    const leadRoute = detail.run.steps.find((s: any) => s.nodeId === "hotroute");
    expect(leadRoute.output.route).toBe("sales-priority");
  });
});

describe("workflow lifecycle and validation", () => {
  it("creates, reads, updates and deletes a workflow scoped to its workspace", async () => {
    const { cookie } = await newWorkspace();
    const other = await newWorkspace();

    const created = await createWorkflow(cookie, { name: "QA: Lifecycle", description: "first", graph: approvalGraph });
    expect(created.res.status).toBe(201);
    const wf = created.data.workflow;
    expect(wf.id).toMatch(/^wf_/);
    expect(wf.status).toBe("draft");
    expect(wf.graph.nodes).toHaveLength(4);

    const list = await jsonBody(await workflowsRoute.GET(request("/api/workflows", { cookie })));
    expect(list.workflows.map((w: any) => w.id)).toContain(wf.id);

    const patched = await workflowRoute.PATCH(
      request(`/api/workflows/${wf.id}`, { method: "PATCH", body: { name: "QA: Renamed", description: "second" }, cookie }),
      params({ id: wf.id }),
    );
    expect(patched.status).toBe(200);
    const patchedData = await jsonBody(patched);
    expect(patchedData.workflow.name).toBe("QA: Renamed");
    expect(patchedData.workflow.description).toBe("second");

    const crossOrgGet = await workflowRoute.GET(request(`/api/workflows/${wf.id}`, { cookie: other.cookie }), params({ id: wf.id }));
    expect(crossOrgGet.status).toBe(404);
    const crossOrgPatch = await workflowRoute.PATCH(
      request(`/api/workflows/${wf.id}`, { method: "PATCH", body: { name: "Hijacked" }, cookie: other.cookie }),
      params({ id: wf.id }),
    );
    expect(crossOrgPatch.status).toBe(404);
    const crossOrgDelete = await workflowRoute.DELETE(
      request(`/api/workflows/${wf.id}`, { method: "DELETE", cookie: other.cookie }),
      params({ id: wf.id }),
    );
    expect(crossOrgDelete.status).toBe(404);

    const removed = await workflowRoute.DELETE(request(`/api/workflows/${wf.id}`, { method: "DELETE", cookie }), params({ id: wf.id }));
    expect(removed.status).toBe(200);
    const gone = await workflowRoute.GET(request(`/api/workflows/${wf.id}`, { cookie }), params({ id: wf.id }));
    expect(gone.status).toBe(404);
  });

  it("rejects unknown node types, missing templates and graphs with invalid shapes", async () => {
    const { cookie } = await newWorkspace();

    const unknownNode = await createWorkflow(cookie, {
      name: "QA: Bad graph",
      graph: { nodes: [{ id: "n1", type: "does.not.exist" }], edges: [] },
    });
    expect(unknownNode.res.status).toBe(400);
    expect(unknownNode.data.error).toBe('Unknown node type "does.not.exist".');

    const missingGraph = await createWorkflow(cookie, { name: "QA: No graph", graph: { nodes: "nope" } });
    expect(missingGraph.res.status).toBe(400);
    expect(missingGraph.data.error).toMatch(/nodes array/i);

    const missingTemplate = await createWorkflow(cookie, { name: "QA: Missing tpl", templateId: "no-such-template" });
    expect(missingTemplate.res.status).toBe(404);
    expect(missingTemplate.data.error).toBe("Template not found.");

    const fromTemplate = await createWorkflow(cookie, { templateId: "approval-refund" });
    expect(fromTemplate.res.status).toBe(201);
    expect(fromTemplate.data.workflow.name).toBe("Approval-gated refund");
    expect(fromTemplate.data.workflow.graph.nodes).toHaveLength(3);
  });

  it("enforces the Starter workflow limit at the boundary", async () => {
    const { cookie } = await newWorkspace();
    for (let i = 1; i <= 5; i++) {
      const { res } = await createWorkflow(cookie, { name: `QA: Workflow ${i}`, graph: { nodes: [], edges: [] } });
      expect(res.status).toBe(201);
    }
    const over = await createWorkflow(cookie, { name: "QA: Workflow 6", graph: { nodes: [], edges: [] } });
    expect(over.res.status).toBe(402);
    expect(over.data.error).toContain("Starter plan includes 5 workflows");
  });
});

describe("runs, approvals and plan gating", () => {
  it("blocks approval nodes on Starter, then pauses, approves and preserves data downstream on Pro", async () => {
    const { cookie } = await newWorkspace();
    const other = await newWorkspace();
    const created = await createWorkflow(cookie, { name: "QA: Approval flow", graph: approvalGraph });
    const wfId = created.data.workflow.id;

    const blockedPublish = await publish(cookie, wfId);
    expect(blockedPublish.res.status).toBe(402);
    expect(blockedPublish.data.error).toMatch(/needs the Pro plan/i);

    const blockedRun = await runRoute.POST(request(`/api/workflows/${wfId}/run`, { method: "POST", body: {}, cookie }), params({ id: wfId }));
    expect(blockedRun.status).toBe(402);

    const upgraded = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "pro" }, cookie }));
    expect(upgraded.status).toBe(200);
    expect((await jsonBody(upgraded)).org.plan).toBe("pro");

    const published = await publish(cookie, wfId);
    expect(published.res.status).toBe(200);
    expect(published.data.workflow.status).toBe("published");

    const runRes = await runRoute.POST(request(`/api/workflows/${wfId}/run`, { method: "POST", body: {}, cookie }), params({ id: wfId }));
    expect(runRes.status).toBe(200);
    const runData = await jsonBody(runRes);
    expect(runData.run.status).toBe("waiting");
    const approvalStep = runData.run.steps.find((s: any) => s.nodeId === "approve");
    expect(approvalStep.status).toBe("waiting");
    const runId = runData.run.id;

    const crossOrgRun = await runDetailRoute.GET(request(`/api/runs/${runId}`, { cookie: other.cookie }), params({ id: runId }));
    expect(crossOrgRun.status).toBe(404);
    const crossOrgApprove = await approveRoute.POST(
      request(`/api/runs/${runId}/approve`, { method: "POST", body: { nodeId: "approve", approved: true }, cookie: other.cookie }),
      params({ id: runId }),
    );
    expect(crossOrgApprove.status).toBe(404);

    const approved = await approveRoute.POST(
      request(`/api/runs/${runId}/approve`, { method: "POST", body: { nodeId: "approve", approved: true }, cookie }),
      params({ id: runId }),
    );
    expect(approved.status).toBe(200);
    const approvedData = await jsonBody(approved);
    expect(approvedData.run.status).toBe("success");

    const detail = await jsonBody(await runDetailRoute.GET(request(`/api/runs/${runId}`, { cookie }), params({ id: runId })));
    const codeStep = detail.run.steps.find((s: any) => s.nodeId === "code");
    const doneStep = detail.run.steps.find((s: any) => s.nodeId === "done");
    expect(codeStep.output).toMatchObject({ upper: "QA ORDER", doubled: 500 });
    expect(doneStep.output).toMatchObject({ approvedFlow: true, amount: 500, label: "QA ORDER" });

    const secondApproval = await approveRoute.POST(
      request(`/api/runs/${runId}/approve`, { method: "POST", body: { nodeId: "approve", approved: true }, cookie }),
      params({ id: runId }),
    );
    expect(secondApproval.status).toBe(400);
    expect((await jsonBody(secondApproval)).error).toBe("This run is not waiting for approval.");
  });

  it("rejects an approval without running downstream steps", async () => {
    const { cookie } = await newWorkspace();
    await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "pro" }, cookie }));
    const created = await createWorkflow(cookie, { name: "QA: Reject flow", graph: approvalGraph });
    const wfId = created.data.workflow.id;
    await publish(cookie, wfId);

    const runRes = await runRoute.POST(request(`/api/workflows/${wfId}/run`, { method: "POST", body: {}, cookie }), params({ id: wfId }));
    const runId = (await jsonBody(runRes)).run.id;

    const rejected = await approveRoute.POST(
      request(`/api/runs/${runId}/approve`, { method: "POST", body: { nodeId: "approve", approved: false }, cookie }),
      params({ id: runId }),
    );
    expect(rejected.status).toBe(200);
    const rejectedData = await jsonBody(rejected);
    expect(rejectedData.run.status).toBe("cancelled");
    expect(rejectedData.run.error).toBe("Rejected at approval step.");
    const approvalStep = rejectedData.run.steps.find((s: any) => s.nodeId === "approve");
    expect(approvalStep.branch).toBe("rejected");
    expect(approvalStep.output.approved).toBe(false);
    const doneStep = rejectedData.run.steps.find((s: any) => s.nodeId === "done");
    expect(doneStep == null || doneStep.status === "skipped").toBe(true);
  });

  it("rejects invalid manual graph config and empty runs with clear errors", async () => {
    const { cookie } = await newWorkspace();
    const empty = await createWorkflow(cookie, { name: "QA: Empty", graph: { nodes: [], edges: [] } });
    const emptyRun = await runRoute.POST(
      request(`/api/workflows/${empty.data.workflow.id}/run`, { method: "POST", body: {}, cookie }),
      params({ id: empty.data.workflow.id }),
    );
    expect(emptyRun.status).toBe(400);
    expect((await jsonBody(emptyRun)).error).toBe("This workflow has no nodes yet.");

    const badSample = await createWorkflow(cookie, {
      name: "QA: Bad sample",
      graph: {
        nodes: [{ id: "manual", type: "trigger.manual", name: "Manual", config: { sample: "{not json" } }],
        edges: [],
      },
    });
    const badRun = await runRoute.POST(
      request(`/api/workflows/${badSample.data.workflow.id}/run`, { method: "POST", body: {}, cookie }),
      params({ id: badSample.data.workflow.id }),
    );
    expect(badRun.status).toBeGreaterThanOrEqual(400);
    expect((await jsonBody(badRun)).error).toBe("Sample payload on the manual trigger is not valid JSON.");
  });

  it("enforces the monthly run quota boundary", () => {
    expect(checkRunQuota(0, "starter")).toBeNull();
    expect(checkRunQuota(499, "starter")).toBeNull();
    expect(checkRunQuota(500, "starter")).toBe("Monthly run limit reached (500/500 on Starter). Upgrade the plan in Settings to keep running workflows.");
    expect(checkRunQuota(501, "starter")).toMatch(/501\/500/);
    expect(checkRunQuota(24999, "pro")).toBeNull();
    expect(checkRunQuota(25000, "pro")).toMatch(/25000\/25000 on Pro/);
  });
});

describe("webhook, form and chat triggers", () => {
  it("validates webhook secrets, runs signed calls and stops unpublished hooks", async () => {
    const { cookie } = await newWorkspace();
    const created = await createWorkflow(cookie, {
      name: "QA: Webhook flow",
      graph: {
        nodes: [
          { id: "hook", type: "trigger.webhook", name: "Webhook", config: { secret: "qa-webhook-pass" } },
          { id: "set", type: "core.set", name: "Set fields", config: { json: '{"echo": "{{ $json.name }}", "gotQuery": "{{ $json.query.source }}"}' } },
        ],
        edges: [{ source: "hook", target: "set" }],
      },
    });
    const wfId = created.data.workflow.id;
    const published = await publish(cookie, wfId);
    const hookId = published.data.workflow.webhookId;
    expect(hookId).toBeTruthy();

    const wrong = await hooksRoute.POST(
      request(`/api/hooks/${hookId}`, { method: "POST", body: { name: "blocked" }, headers: { "x-webhook-secret": "wrong" } }),
      params({ workflowId: hookId }),
    );
    expect(wrong.status).toBe(401);
    expect((await jsonBody(wrong)).error).toBe("Invalid x-webhook-secret header.");

    const missing = await hooksRoute.POST(request(`/api/hooks/${hookId}`, { method: "POST", body: { name: "blocked" } }), params({ workflowId: hookId }));
    expect(missing.status).toBe(401);

    const ok = await hooksRoute.POST(
      request(`/api/hooks/${hookId}?source=qa`, { method: "POST", body: { name: "Ada" }, headers: { "x-webhook-secret": "qa-webhook-pass" } }),
      params({ workflowId: hookId }),
    );
    expect(ok.status).toBe(202);
    const okData = await jsonBody(ok);
    expect(okData).toMatchObject({ ok: true, status: "success" });
    expect(okData.runId).toBeTruthy();

    const detail = await jsonBody(await runDetailRoute.GET(request(`/api/runs/${okData.runId}`, { cookie }), params({ id: okData.runId })));
    const setStep = detail.run.steps.find((s: any) => s.nodeId === "set");
    expect(setStep.output).toMatchObject({ echo: "Ada", gotQuery: "qa" });

    const unpublished = await publish(cookie, wfId, "unpublish");
    expect(unpublished.res.status).toBe(200);
    const afterUnpublish = await hooksRoute.POST(
      request(`/api/hooks/${hookId}`, { method: "POST", body: { name: "Ada" }, headers: { "x-webhook-secret": "qa-webhook-pass" } }),
      params({ workflowId: hookId }),
    );
    expect(afterUnpublish.status).toBe(404);
  });

  it("rejects invalid form submissions and runs valid ones with typed values", async () => {
    const { cookie } = await newWorkspace();
    const created = await createWorkflow(cookie, {
      name: "QA: Form flow",
      graph: {
        nodes: [
          {
            id: "form",
            type: "trigger.form",
            name: "Form",
            config: {
              title: "QA intake",
              description: "Automated test form",
              fields: JSON.stringify([
                { key: "name", label: "Your name", type: "text" },
                { key: "email", label: "Work email", type: "email" },
                { key: "seats", label: "Seats", type: "number" },
              ]),
            },
          },
          { id: "set", type: "core.set", name: "Set fields", config: { json: '{"name": "{{ $json.name }}", "email": "{{ $json.email }}", "seats": "{{ $json.seats }}"}' } },
        ],
        edges: [{ source: "form", target: "set" }],
      },
    });
    const wfId = created.data.workflow.id;
    const beforePublish = await formsRoute.GET(request("/api/forms/any/form"), params({ workflowId: "any", nodeId: "form" }));
    expect(beforePublish.status).toBe(404);

    const hookId = (await publish(cookie, wfId)).data.workflow.webhookId;

    const schemaRes = await formsRoute.GET(request(`/api/forms/${hookId}/form`), params({ workflowId: hookId, nodeId: "form" }));
    expect(schemaRes.status).toBe(200);
    const schema = await jsonBody(schemaRes);
    expect(schema).toEqual({
      title: "QA intake",
      description: "Automated test form",
      fields: [
        { key: "name", label: "Your name", type: "text" },
        { key: "email", label: "Work email", type: "email" },
        { key: "seats", label: "Seats", type: "number" },
      ],
    });

    const missing = await formsRoute.POST(
      request(`/api/forms/${hookId}/form`, { method: "POST", body: { name: "", email: "a@b.co", seats: 2 } }),
      params({ workflowId: hookId, nodeId: "form" }),
    );
    expect(missing.status).toBe(400);
    expect((await jsonBody(missing)).error).toBe("Your name is required.");

    const badEmail = await formsRoute.POST(
      request(`/api/forms/${hookId}/form`, { method: "POST", body: { name: "Grace", email: "bad", seats: 2 } }),
      params({ workflowId: hookId, nodeId: "form" }),
    );
    expect(badEmail.status).toBe(400);
    expect((await jsonBody(badEmail)).error).toBe("Work email must be a valid email address.");

    const badNumber = await formsRoute.POST(
      request(`/api/forms/${hookId}/form`, { method: "POST", body: { name: "Grace", email: "grace@example.test", seats: "many" } }),
      params({ workflowId: hookId, nodeId: "form" }),
    );
    expect(badNumber.status).toBe(400);
    expect((await jsonBody(badNumber)).error).toBe("Seats must be a number.");

    const ok = await formsRoute.POST(
      request(`/api/forms/${hookId}/form`, { method: "POST", body: { name: "Grace Hopper", email: "grace@example.test", seats: "3" } }),
      params({ workflowId: hookId, nodeId: "form" }),
    );
    expect(ok.status).toBe(200);
    const okData = await jsonBody(ok);
    expect(okData).toMatchObject({ ok: true, status: "success" });
    const detail = await jsonBody(await runDetailRoute.GET(request(`/api/runs/${okData.runId}`, { cookie }), params({ id: okData.runId })));
    const setStep = detail.run.steps.find((s: any) => s.nodeId === "set");
    expect(setStep.output).toEqual({ name: "Grace Hopper", email: "grace@example.test", seats: 3 });
  });

  it("handles hosted chat validation and reports the missing AI provider clearly", async () => {
    const { cookie } = await newWorkspace();
    const created = await createWorkflow(cookie, {
      name: "QA: Chat flow",
      graph: {
        nodes: [
          { id: "chat", type: "trigger.chat", name: "Chat", config: { welcome: "Hello" } },
          { id: "agent", type: "ai.agent", name: "AI Agent", config: { system: "Be concise.", prompt: "{{ $json.message }}", model: "auto" } },
        ],
        edges: [{ source: "chat", target: "agent" }],
      },
    });
    const wfId = created.data.workflow.id;

    const blockedPublish = await publish(cookie, wfId);
    expect(blockedPublish.res.status).toBe(402);
    await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "pro" }, cookie }));

    const hookId = (await publish(cookie, wfId)).data.workflow.webhookId;
    expect(hookId).toBeTruthy();

    const empty = await chatRoute.POST(request(`/api/chat/${hookId}/chat`, { method: "POST", body: { message: "   " } }), params({ workflowId: hookId, nodeId: "chat" }));
    expect(empty.status).toBe(400);
    expect((await jsonBody(empty)).error).toBe("Type a message first.");

    const tooLong = await chatRoute.POST(
      request(`/api/chat/${hookId}/chat`, { method: "POST", body: { message: "x".repeat(2001) } }),
      params({ workflowId: hookId, nodeId: "chat" }),
    );
    expect(tooLong.status).toBe(400);
    expect((await jsonBody(tooLong)).error).toBe("Keep messages under 2000 characters.");

    const noProvider = await chatRoute.POST(
      request(`/api/chat/${hookId}/chat`, { method: "POST", body: { message: "Hello" } }),
      params({ workflowId: hookId, nodeId: "chat" }),
    );
    expect(noProvider.status).toBe(500);
    expect((await jsonBody(noProvider)).error).toMatch(/No AI provider key found/);
  });

  it("gates the AI workflow builder by plan and validates the prompt", async () => {
    const { cookie } = await newWorkspace();
    const blocked = await aiBuildRoute.POST(request("/api/ai/build", { method: "POST", body: { prompt: "Build a lead flow" }, cookie }));
    expect(blocked.status).toBe(402);
    expect((await jsonBody(blocked)).error).toMatch(/Pro and Scale/);

    await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "pro" }, cookie }));

    const empty = await aiBuildRoute.POST(request("/api/ai/build", { method: "POST", body: { prompt: "  " }, cookie }));
    expect(empty.status).toBe(400);
    expect((await jsonBody(empty)).error).toBe("Describe the workflow you want to build.");

    const tooLong = await aiBuildRoute.POST(request("/api/ai/build", { method: "POST", body: { prompt: "x".repeat(1501) }, cookie }));
    expect(tooLong.status).toBe(400);
    expect((await jsonBody(tooLong)).error).toBe("Keep the description under 1500 characters.");

    const ok = await aiBuildRoute.POST(
      request("/api/ai/build", { method: "POST", body: { prompt: "When a lead fills a form, score them and alert sales on Slack" }, cookie }),
    );
    expect(ok.status).toBe(200);
    const data = await jsonBody(ok);
    expect(Array.isArray(data.graph.nodes)).toBe(true);
    expect(data.graph.nodes.length).toBeGreaterThan(0);
  });
});

describe("connections, search and workspace settings", () => {
  it("creates connections without leaking secrets and enforces the Starter limit", async () => {
    const { cookie } = await newWorkspace();
    const other = await newWorkspace();

    const badType = await credentialsRoute.POST(request("/api/credentials", { method: "POST", body: { name: "X", type: "nope", secrets: {} }, cookie }));
    expect(badType.status).toBe(400);
    expect((await jsonBody(badType)).error).toBe("Choose a supported connection type.");

    const noName = await credentialsRoute.POST(request("/api/credentials", { method: "POST", body: { name: "", type: "slack", secrets: { token: "placeholder-1" } }, cookie }));
    expect(noName.status).toBe(400);
    expect((await jsonBody(noName)).error).toBe("Give this connection a name.");

    const noSecret = await credentialsRoute.POST(request("/api/credentials", { method: "POST", body: { name: "Slack", type: "slack", secrets: {} }, cookie }));
    expect(noSecret.status).toBe(400);
    expect((await jsonBody(noSecret)).error).toMatch(/is required for a Slack connection/);

    const ids: string[] = [];
    const values = ["placeholder-a", "placeholder-b", "placeholder-c"];
    for (let i = 0; i < 3; i++) {
      const res = await credentialsRoute.POST(
        request("/api/credentials", { method: "POST", body: { name: `QA Slack ${i + 1}`, type: "slack", secrets: { token: values[i] } }, cookie }),
      );
      expect(res.status).toBe(201);
      const data = await jsonBody(res);
      ids.push(data.credential.id);
      expect(JSON.stringify(data)).not.toContain(values[i]);
    }

    const over = await credentialsRoute.POST(
      request("/api/credentials", { method: "POST", body: { name: "QA Slack 4", type: "slack", secrets: { token: "placeholder-d" } }, cookie }),
    );
    expect(over.status).toBe(402);
    expect((await jsonBody(over)).error).toContain("Starter plan includes 3 connections");

    const listRes = await credentialsRoute.GET(request("/api/credentials", { cookie }));
    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    expect(listText).toContain("QA Slack 1");
    for (const value of values) expect(listText).not.toContain(value);

    const crossDelete = await credentialRoute.DELETE(
      request(`/api/credentials/${ids[0]}`, { method: "DELETE", cookie: other.cookie }),
      params({ id: ids[0] }),
    );
    expect(crossDelete.status).toBe(404);

    const removed = await credentialRoute.DELETE(request(`/api/credentials/${ids[0]}`, { method: "DELETE", cookie }), params({ id: ids[0] }));
    expect(removed.status).toBe(200);

    const replacement = await credentialsRoute.POST(
      request("/api/credentials", { method: "POST", body: { name: "QA Slack replacement", type: "slack", secrets: { token: "placeholder-e" } }, cookie }),
    );
    expect(replacement.status).toBe(201);

    const deleteMissing = await credentialRoute.DELETE(request("/api/credentials/cred_missing", { method: "DELETE", cookie }), params({ id: "cred_missing" }));
    expect(deleteMissing.status).toBe(404);
  });

  it("searches only the caller's workflows with cursor paging and filters", async () => {
    const { cookie } = await newWorkspace();
    const other = await newWorkspace();
    for (let i = 1; i <= 3; i++) {
      await createWorkflow(cookie, { name: `Zebra Billing Sync ${i}`, description: "Invoice reconciliation", graph: { nodes: [], edges: [] } });
    }

    const res = await searchRoute.GET(request("/api/search?q=zebra&type=workflow", { cookie }));
    expect(res.status).toBe(200);
    const data = await jsonBody(res);
    expect(data.results).toHaveLength(3);
    expect(data.results.every((r: any) => r.title.includes("Zebra Billing Sync"))).toBe(true);

    const clamped = await jsonBody(await searchRoute.GET(request("/api/search?q=zebra&type=workflow&limit=999", { cookie })));
    expect(clamped.results.length).toBeLessThanOrEqual(50);
    const limited = await jsonBody(await searchRoute.GET(request("/api/search?q=zebra&type=workflow&limit=2", { cookie })));
    expect(limited.results).toHaveLength(2);
    expect(limited.nextCursor).toBeTruthy();
    const page2 = await jsonBody(
      await searchRoute.GET(request(`/api/search?q=zebra&type=workflow&limit=2&cursor=${encodeURIComponent(limited.nextCursor)}`, { cookie })),
    );
    expect(page2.results).toHaveLength(1);

    const publishedOnly = await jsonBody(await searchRoute.GET(request("/api/search?q=zebra&type=workflow&status=published", { cookie })));
    expect(publishedOnly.results).toHaveLength(0);

    const otherOrg = await jsonBody(await searchRoute.GET(request("/api/search?q=zebra&type=workflow", { cookie: other.cookie })));
    expect(otherOrg.results).toHaveLength(0);

    const templates = await jsonBody(await searchRoute.GET(request("/api/search?q=refund&type=template", { cookie })));
    expect(templates.results.some((r: any) => r.id === "approval-refund")).toBe(true);

    const badType = await searchRoute.GET(request("/api/search?q=zebra&type=bogus", { cookie }));
    expect(badType.status).toBe(400);
    expect((await jsonBody(badType)).error).toBe("type must be workflow or template.");

    const badStatus = await searchRoute.GET(request("/api/search?q=zebra&type=workflow&status=archived", { cookie }));
    expect(badStatus.status).toBe(400);
    expect((await jsonBody(badStatus)).error).toBe("status must be draft or published.");
  });

  it("validates workspace name boundaries and plan changes", async () => {
    const { cookie } = await newWorkspace();

    const tooShort = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "A" }, cookie }));
    expect(tooShort.status).toBe(400);
    expect((await jsonBody(tooShort)).error).toBe("Workspace name must be between 2 and 60 characters.");

    const tooLong = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "x".repeat(61) }, cookie }));
    expect(tooLong.status).toBe(400);

    const twoChars = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "AB" }, cookie }));
    expect(twoChars.status).toBe(200);
    expect((await jsonBody(twoChars)).org.name).toBe("AB");

    const sixtyChars = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "x".repeat(60) }, cookie }));
    expect(sixtyChars.status).toBe(200);
    expect((await jsonBody(sixtyChars)).org.name).toBe("x".repeat(60));

    const badPlan = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "enterprise" }, cookie }));
    expect(badPlan.status).toBe(400);
    expect((await jsonBody(badPlan)).error).toBe("Unknown plan.");

    const scale = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "scale" }, cookie }));
    expect(scale.status).toBe(200);
    expect((await jsonBody(scale)).org.plan).toBe("scale");
  });

  it("rejects workspace changes from non-owner members", async () => {
    const { cookie, email } = await newWorkspace();
    getDb().prepare("UPDATE memberships SET role = 'member' WHERE user_id = (SELECT id FROM users WHERE email = ?)").run(email);

    const rename = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "Member Rename" }, cookie }));
    expect(rename.status).toBe(403);
    expect((await jsonBody(rename)).error).toBe("Only the workspace owner can change settings.");

    const upgrade = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "pro" }, cookie }));
    expect(upgrade.status).toBe(403);
  });

  it("rejects plan changes in production but still allows owner name changes", async () => {
    const { cookie } = await newWorkspace();
    const previous = process.env.NODE_ENV;
    setNodeEnv("production");
    try {
      const plan = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { plan: "pro" }, cookie }));
      expect(plan.status).toBe(403);
      expect((await jsonBody(plan)).error).toBe("Plan changes are handled through billing.");

      const rename = await orgRoute.PATCH(request("/api/org", { method: "PATCH", body: { name: "Prod Workspace" }, cookie }));
      expect(rename.status).toBe(200);
      expect((await jsonBody(rename)).org.name).toBe("Prod Workspace");
    } finally {
      setNodeEnv(previous);
    }
  });

  it("errors when signing sessions in production without a long enough secret", async () => {
    const { email } = await newWorkspace();
    const db = getDb();
    const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string };
    const org = db.prepare("SELECT org_id AS id FROM memberships WHERE user_id = ?").get(user.id) as { id: string };
    const previousEnv = process.env.NODE_ENV;
    const previousSecret = process.env.PAPAFLOW_SESSION_SECRET;
    setNodeEnv("production");
    try {
      delete process.env.PAPAFLOW_SESSION_SECRET;
      expect(() => createSession(user.id, org.id)).toThrow(/PAPAFLOW_SESSION_SECRET/);

      process.env.PAPAFLOW_SESSION_SECRET = "too-short";
      expect(() => createSession(user.id, org.id)).toThrow(/at least 32 characters/);

      process.env.PAPAFLOW_SESSION_SECRET = "s".repeat(40);
      expect(createSession(user.id, org.id)).toMatch(/^ses_/);
    } finally {
      setNodeEnv(previousEnv);
      if (previousSecret === undefined) delete process.env.PAPAFLOW_SESSION_SECRET;
      else process.env.PAPAFLOW_SESSION_SECRET = previousSecret;
    }
  });
});
