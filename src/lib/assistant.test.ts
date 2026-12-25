import { describe, expect, it } from "vitest";
import {
  AssistantError,
  buildPlanSteps,
  findMissingConnections,
  normalizeAssistantMessages,
  runAssistant,
} from "./assistant";
import type { WorkflowGraph } from "./types";

const branchGraph: WorkflowGraph = {
  nodes: [
    { id: "form", type: "trigger.form", name: "Website form", position: { x: 0, y: 140 }, config: { title: "Contact form" } },
    { id: "check", type: "core.if", name: "Big deal?", position: { x: 280, y: 140 }, config: { left: "{{ $json.amount }}", operator: "gt", right: "100" } },
    { id: "slack", type: "slack.send", name: "Alert #billing", position: { x: 560, y: 0 }, config: { channel: "#billing", message: "New deal" } },
    { id: "airtable", type: "airtable.create_record", name: "Save lead", position: { x: 560, y: 280 }, config: { table: "Leads" } },
    { id: "approval", type: "core.approval", name: "Manager approval", position: { x: 840, y: 280 }, config: { message: "Approve?" } },
  ],
  edges: [
    { id: "e1", source: "form", sourceHandle: null, target: "check", targetHandle: null },
    { id: "e2", source: "check", sourceHandle: "true", target: "slack", targetHandle: null },
    { id: "e3", source: "check", sourceHandle: "false", target: "airtable", targetHandle: null },
    { id: "e4", source: "airtable", sourceHandle: null, target: "approval", targetHandle: null },
  ],
};

const plan = {
  kind: "plan",
  reply: "I'll alert billing for big deals and save the rest to Airtable.",
  name: "Website lead router",
  description: "Routes website form submissions by deal size.",
  graph: branchGraph,
};

function fakeOpenAi(content: string, onRequest?: (body: any) => void) {
  const fn = (async (_url: string | URL | Request, init?: RequestInit) => {
    if (onRequest && typeof init?.body === "string") onRequest(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch;
  return fn;
}

const env = { OPENAI_API_KEY: "test-key" };

describe("assistant missing connections", () => {
  it("flags Slack and Airtable when no credentials exist, but not the optional approval Slack field", () => {
    const missing = findMissingConnections(branchGraph, []);
    expect(missing.map((m) => m.type).sort()).toEqual(["airtable", "slack"]);
    expect(missing.every((m) => m.nodeId !== "approval")).toBe(true);
    expect(missing.find((m) => m.type === "slack")?.nodeId).toBe("slack");
  });

  it("clears a connection once a matching credential type exists", () => {
    const missing = findMissingConnections(branchGraph, [{ type: "slack" }]);
    expect(missing.map((m) => m.type)).toEqual(["airtable"]);
  });
});

describe("assistant plan steps", () => {
  it("puts the trigger first and labels condition branches with their targets", () => {
    const missing = findMissingConnections(branchGraph, [{ type: "slack" }]);
    const steps = buildPlanSteps(branchGraph, missing);
    expect(steps[0]).toMatchObject({ id: "form", kind: "trigger" });
    const condition = steps.find((s) => s.id === "check");
    expect(condition?.kind).toBe("condition");
    expect(condition?.branches).toEqual([
      { label: "When true", targetName: "Alert #billing" },
      { label: "When false", targetName: "Save lead" },
    ]);
    expect(steps.find((s) => s.id === "airtable")?.missing).toEqual(["Airtable"]);
    expect(steps.find((s) => s.id === "slack")?.missing).toEqual([]);
  });
});

describe("runAssistant", () => {
  it("sends the conversation to the model and returns a clarifying question", async () => {
    let sent: any = null;
    const result = await runAssistant(
      [{ role: "user", content: "Alert me when a payment fails" }],
      {
        env,
        credentials: [],
        fetchImpl: fakeOpenAi(
          JSON.stringify({ kind: "question", reply: "Happy to help.", question: "Where should the alert go?", options: ["Slack", "Email"] }),
          (body) => { sent = body; },
        ),
      },
    );
    expect(result.kind).toBe("question");
    if (result.kind === "question") {
      expect(result.question).toBe("Where should the alert go?");
      expect(result.options).toEqual(["Slack", "Email"]);
    }
    expect(sent.messages[0].role).toBe("system");
    expect(sent.messages[sent.messages.length - 1]).toEqual({ role: "user", content: "Alert me when a payment fails" });
  });

  it("returns a plan with ordered steps and server-computed missing connections", async () => {
    const result = await runAssistant([{ role: "user", content: "Route website form leads" }], {
      env,
      credentials: [{ type: "slack" }],
      fetchImpl: fakeOpenAi("```json\n" + JSON.stringify(plan) + "\n```"),
    });
    expect(result.kind).toBe("plan");
    if (result.kind !== "plan") return;
    expect(result.name).toBe("Website lead router");
    expect(result.steps[0].kind).toBe("trigger");
    expect(result.missingConnections.map((m) => m.type)).toEqual(["airtable"]);
    expect(result.graph.nodes).toHaveLength(5);
    expect(result.graph.edges).toHaveLength(4);
  });

  it("rejects a plan with no trigger node", async () => {
    const noTrigger = {
      kind: "plan",
      reply: "Done",
      name: "Broken plan",
      description: "No trigger",
      graph: {
        nodes: [{ id: "slack", type: "slack.send", name: "Slack", position: { x: 0, y: 0 }, config: { channel: "#ops", message: "hi" } }],
        edges: [],
      },
    };
    await expect(
      runAssistant([{ role: "user", content: "Post to Slack" }], { env, credentials: [], fetchImpl: fakeOpenAi(JSON.stringify(noTrigger)) }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/no trigger/i) });
  });

  it("explains when no AI provider is configured", async () => {
    const err = await runAssistant([{ role: "user", content: "Build something" }], { env: {}, credentials: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(AssistantError);
    expect(err.status).toBe(503);
    expect(err.message).toMatch(/isn't connected/);
    expect(err.message).toMatch(/description is still here/i);
  });

  it("turns provider failures into a clear retryable error", async () => {
    const failing = (async () =>
      new Response(JSON.stringify({ error: { message: "Rate limit exceeded" } }), {
        status: 429,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const err = await runAssistant([{ role: "user", content: "Build something" }], { env, credentials: [], fetchImpl: failing }).catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.message).toBe("The AI request failed: Rate limit exceeded. Your description is still here — try again in a moment.");
  });

  it("reports an unreadable model reply clearly", async () => {
    const err = await runAssistant([{ role: "user", content: "Build something" }], {
      env,
      credentials: [],
      fetchImpl: fakeOpenAi("Sure! I will build that for you."),
    }).catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.message).toMatch(/couldn't read/i);
  });
});

describe("normalizeAssistantMessages", () => {
  it("requires a non-empty conversation that ends with the user", () => {
    expect(() => normalizeAssistantMessages([])).toThrow(/Describe the workflow/);
    expect(() => normalizeAssistantMessages([{ role: "assistant", content: "Hi" }])).toThrow(/last message must be from you/);
    expect(() => normalizeAssistantMessages([{ role: "user", content: "x".repeat(6001) }])).toThrow(/under 6000/);
    expect(() => normalizeAssistantMessages([{ role: "system", content: "hack" }])).toThrow(/Invalid conversation role/);
  });

  it("trims and keeps valid turns", () => {
    expect(normalizeAssistantMessages([{ role: "user", content: "  Send a Slack alert  " }])).toEqual([
      { role: "user", content: "Send a Slack alert" },
    ]);
  });
});
