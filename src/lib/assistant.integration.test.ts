import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as signUpRoute from "@/app/api/auth/sign-up/route";
import * as demoRoute from "@/app/api/auth/demo/route";
import * as assistantRoute from "@/app/api/ai/assistant/route";
import * as workflowsRoute from "@/app/api/workflows/route";
import { getDb } from "./db";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "papaflow-assistant-test-"));
process.env.PAPAFLOW_DB_PATH = path.join(tmpDir, "test.db");
process.env.PAPAFLOW_DATA_DIR = tmpDir;
const providerKeys = ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY"];
for (const key of providerKeys) delete process.env[key];

function request(url: string, init: { method?: string; body?: unknown; cookie?: string } = {}): NextRequest {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = `pf_session=${init.cookie}`;
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  return new NextRequest(`http://localhost${url}`, { method: init.method ?? "GET", headers, body });
}

function sessionCookie(res: Response): string {
  return /pf_session=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";
}

const planGraph = {
  nodes: [
    { id: "form", type: "trigger.form", name: "Website form", position: { x: 0, y: 140 }, config: { title: "Contact form" } },
    { id: "slack", type: "slack.send", name: "Alert #billing", position: { x: 280, y: 140 }, config: { channel: "#billing", message: "New lead" } },
    { id: "table", type: "airtable.create_record", name: "Save lead", position: { x: 560, y: 140 }, config: { table: "Leads" } },
  ],
  edges: [
    { id: "e1", source: "form", sourceHandle: null, target: "slack" },
    { id: "e2", source: "slack", sourceHandle: null, target: "table" },
  ],
};

function fakeModel(content: string) {
  return vi.fn(async () =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
}

let demoCookie = "";
async function getDemoCookie() {
  if (demoCookie) return demoCookie;
  const res = await demoRoute.POST(request("/api/auth/demo", { method: "POST" }));
  expect(res.status).toBe(200);
  demoCookie = sessionCookie(res);
  return demoCookie;
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of providerKeys) delete process.env[key];
});

afterAll(() => {
  try {
    getDb().close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("POST /api/ai/assistant", () => {
  it("requires a signed-in session", async () => {
    const res = await assistantRoute.POST(request("/api/ai/assistant", { method: "POST", body: { messages: [{ role: "user", content: "Build it" }] } }));
    expect(res.status).toBe(401);
  });

  it("rejects workspaces on the Starter plan", async () => {
    const signUp = await signUpRoute.POST(
      request("/api/auth/sign-up", {
        method: "POST",
        body: { name: "Starter User", email: "starter-assistant@example.test", password: "correct-horse-battery", orgName: "Starter Org" },
      }),
    );
    const res = await assistantRoute.POST(
      request("/api/ai/assistant", { method: "POST", body: { messages: [{ role: "user", content: "Build it" }] }, cookie: sessionCookie(signUp) }),
    );
    expect(res.status).toBe(402);
    expect((await res.json()).error).toMatch(/Pro and Scale/);
  });

  it("returns a clear error when no AI provider is configured", async () => {
    const cookie = await getDemoCookie();
    const res = await assistantRoute.POST(
      request("/api/ai/assistant", { method: "POST", body: { messages: [{ role: "user", content: "Build it" }] }, cookie }),
    );
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.error).toMatch(/isn't connected/);
    expect(data.error).toMatch(/description is still here/i);
  });

  it("rejects malformed conversations and messages", async () => {
    const cookie = await getDemoCookie();
    const empty = await assistantRoute.POST(request("/api/ai/assistant", { method: "POST", body: { messages: [] }, cookie }));
    expect(empty.status).toBe(400);
    const tooLong = await assistantRoute.POST(
      request("/api/ai/assistant", { method: "POST", body: { messages: [{ role: "user", content: "x".repeat(7000) }] }, cookie }),
    );
    expect(tooLong.status).toBe(400);
  });

  it("returns a clarifying question from the model", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      fakeModel(JSON.stringify({ kind: "question", reply: "One quick question.", question: "Which Slack channel should get the alert?", options: ["#billing", "#general"] })),
    );
    const cookie = await getDemoCookie();
    const res = await assistantRoute.POST(
      request("/api/ai/assistant", { method: "POST", body: { messages: [{ role: "user", content: "Alert me when a payment fails" }] }, cookie }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.result.kind).toBe("question");
    expect(data.result.question).toMatch(/Which Slack channel/);
    expect(data.result.options).toEqual(["#billing", "#general"]);
  });

  it("returns a plan with missing connections, and approving it creates a draft that is not published", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      fakeModel(
        JSON.stringify({
          kind: "plan",
          reply: "I'll alert #billing and save the lead.",
          name: "Website lead router",
          description: "Routes form submissions to Slack and Airtable.",
          graph: planGraph,
        }),
      ),
    );
    const cookie = await getDemoCookie();
    const res = await assistantRoute.POST(
      request("/api/ai/assistant", {
        method: "POST",
        body: {
          messages: [
            { role: "user", content: "When my form is submitted, alert Slack and save it to Airtable" },
            { role: "assistant", content: "One quick question. Which Slack channel should get the alert?" },
            { role: "user", content: "#billing" },
          ],
        },
        cookie,
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.result.kind).toBe("plan");
    expect(data.result.steps.map((s: { id: string }) => s.id)).toEqual(["form", "slack", "table"]);
    expect(data.result.missingConnections.map((m: { type: string }) => m.type).sort()).toEqual(["airtable", "slack"]);

    const created = await workflowsRoute.POST(
      request("/api/workflows", {
        method: "POST",
        body: { name: data.result.name, description: data.result.description, graph: data.result.graph },
        cookie,
      }),
    );
    expect(created.status).toBe(201);
    const wf = (await created.json()).workflow;
    expect(wf.status).toBe("draft");
    expect(wf.graph.nodes).toHaveLength(3);
    expect(wf.graph.edges).toHaveLength(2);
  });

  it("passes through a model failure as a clear 502 error", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: "The model is overloaded" } }), {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const cookie = await getDemoCookie();
    const res = await assistantRoute.POST(
      request("/api/ai/assistant", { method: "POST", body: { messages: [{ role: "user", content: "Build it" }] }, cookie }),
    );
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.error).toMatch(/The AI request failed: The model is overloaded/);
    expect(data.error).toMatch(/description is still here/i);
  });
});
