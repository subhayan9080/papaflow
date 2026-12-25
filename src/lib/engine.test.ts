import { describe, expect, it } from "vitest";
import { executeGraph, topologicalOrder, type EngineStore } from "./engine";
import { EXECUTORS } from "./nodes";
import { defaultConfig } from "./node-catalog";
import type { FlowNode, RunStatus, RunStep, TriggerPayload, WorkflowGraph } from "./types";

function node(id: string, type: string, config: Record<string, unknown> = {}, name = id): FlowNode {
  return { id, type, name, position: { x: 0, y: 0 }, config: { ...defaultConfig(type), ...config } };
}

function edge(source: string, target: string, sourceHandle: string | null = null) {
  return { id: `${source}->${target}:${sourceHandle ?? "out"}`, source, target, sourceHandle, targetHandle: null };
}

type MemoryStore = Omit<EngineStore, "listSteps"> & {
  steps: Map<string, RunStep>;
  run: { status: RunStatus; error: string | null };
  listSteps: () => RunStep[];
};

function memoryStore(): MemoryStore {
  const steps = new Map<string, RunStep>();
  const run = { status: "running" as RunStatus, error: null as string | null };
  return {
    steps,
    run,
    listSteps: () => Array.from(steps.values()),
    saveStep: (step) => {
      steps.set(step.nodeId, { ...step });
    },
    updateRun: (_id, patch) => {
      run.status = patch.status;
      if (patch.error !== undefined) run.error = patch.error;
    },
  };
}

const manualTrigger: TriggerPayload = { kind: "manual", nodeId: "t", data: { message: "hello world", amount: 2500 } };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("topologicalOrder", () => {
  it("orders sources before targets and flags cycles", () => {
    const acyclic: WorkflowGraph = {
      nodes: [node("b", "core.set"), node("a", "trigger.manual")],
      edges: [edge("a", "b")],
    };
    expect(topologicalOrder(acyclic).order.map((n) => n.id)).toEqual(["a", "b"]);
    expect(topologicalOrder(acyclic).cyclic).toBe(false);

    const cyclic: WorkflowGraph = {
      nodes: [node("a", "core.set"), node("b", "core.set")],
      edges: [edge("a", "b"), edge("b", "a")],
    };
    expect(topologicalOrder(cyclic).cyclic).toBe(true);
  });
});

describe("executeGraph", () => {
  it("runs a linear workflow and records every step", async () => {
    const store = memoryStore();
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("s", "core.set", { json: '{"greeting": "hi {{ $json.message }}", "total": "{{ $json.amount }}"}' }),
        node("c", "core.code", { code: "return { ...$json, upper: String($json.message).toUpperCase() };" }),
      ],
      edges: [edge("t", "s"), edge("s", "c")],
    };
    const res = await executeGraph({ graph, runId: "r1", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: EXECUTORS });
    expect(res.status).toBe("success");
    expect(store.run.status).toBe("success");
    const steps = store.listSteps();
    expect(steps.map((s) => s.nodeId)).toEqual(["t", "s", "c"]);
    expect(steps.every((s) => s.status === "success")).toBe(true);
    expect(steps[1].output).toEqual({ message: "hello world", amount: 2500, greeting: "hi hello world", total: 2500 });
    expect((steps[2].output as Record<string, unknown>).upper).toBe("HELLO WORLD");
    expect(res.output).toEqual(steps[2].output);
  });

  it("follows the matching IF branch and skips the other", async () => {
    const store = memoryStore();
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("if", "core.if", { left: "{{ $json.amount }}", operator: "greater_than", right: "1000" }),
        node("hot", "core.set", { json: '{"route":"hot"}' }),
        node("cold", "core.set", { json: '{"route":"cold"}' }),
      ],
      edges: [edge("t", "if"), edge("if", "hot", "true"), edge("if", "cold", "false")],
    };
    const res = await executeGraph({
      graph,
      runId: "r2",
      orgId: "o",
      workflowId: "w",
      trigger: { kind: "manual", nodeId: "t", data: { amount: 2500 } },
      store,
      getSecret: () => null,
      executors: EXECUTORS,
    });
    expect(res.status).toBe("success");
    const byNode = new Map(store.listSteps().map((s) => [s.nodeId, s]));
    expect(byNode.get("if")?.branch).toBe("true");
    expect(byNode.get("hot")?.status).toBe("success");
    expect((byNode.get("hot")?.output as Record<string, unknown>).route).toBe("hot");
    expect(byNode.get("cold")?.status).toBe("skipped");
  });

  it("takes the false branch when the condition does not match", async () => {
    const store = memoryStore();
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("if", "core.if", { left: "{{ $json.message }}", operator: "contains", right: "xyz" }),
        node("yes", "core.set", { json: '{"route":"yes"}' }),
        node("no", "core.set", { json: '{"route":"no"}' }),
      ],
      edges: [edge("t", "if"), edge("if", "yes", "true"), edge("if", "no", "false")],
    };
    await executeGraph({ graph, runId: "r2b", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: EXECUTORS });
    const byNode = new Map(store.listSteps().map((s) => [s.nodeId, s]));
    expect(byNode.get("if")?.branch).toBe("false");
    expect(byNode.get("yes")?.status).toBe("skipped");
    expect((byNode.get("no")?.output as Record<string, unknown>).route).toBe("no");
  });

  it("records the failing step and stops downstream work", async () => {
    const store = memoryStore();
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("bad", "core.code", { code: "throw new Error('boom');" }),
        node("after", "core.set", { json: '{"ok": true}' }),
      ],
      edges: [edge("t", "bad"), edge("bad", "after")],
    };
    const res = await executeGraph({ graph, runId: "r3", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: EXECUTORS });
    expect(res.status).toBe("error");
    expect(res.error).toContain("boom");
    const byNode = new Map(store.listSteps().map((s) => [s.nodeId, s]));
    expect(byNode.get("bad")?.status).toBe("error");
    expect(byNode.get("after")).toBeUndefined();
    expect(store.run.status).toBe("error");
  });

  it("pauses at an approval step and resumes without re-running completed steps", async () => {
    const store = memoryStore();
    let setCalls = 0;
    const counted = {
      ...EXECUTORS,
      "core.set": async (ctx: Parameters<(typeof EXECUTORS)["core.set"]>[0]) => {
        setCalls++;
        return EXECUTORS["core.set"](ctx);
      },
    };
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("prep", "core.set", { json: '{"prepared": true}' }),
        node("approve", "core.approval", { message: "Approve {{ $json.message }}?" }),
        node("after", "core.set", { json: '{"done": true}' }),
      ],
      edges: [edge("t", "prep"), edge("prep", "approve"), edge("approve", "after")],
    };
    const args = { graph, runId: "r4", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: counted };
    const first = await executeGraph(args);
    expect(first.status).toBe("waiting");
    expect(store.run.status).toBe("waiting");
    expect(setCalls).toBe(1);
    const waitingStep = store.steps.get("approve")!;
    expect(waitingStep.status).toBe("waiting");
    expect((waitingStep.output as Record<string, unknown>).message).toBe("Approve hello world?");
    expect(store.steps.get("after")).toBeUndefined();

    // Resume as if an approver accepted.
    store.saveStep({ ...waitingStep, status: "success", branch: "approved", output: { approved: true }, finishedAt: Date.now() });
    const second = await executeGraph(args);
    expect(second.status).toBe("success");
    expect(setCalls).toBe(2); // prep was checkpointed and not repeated; only "after" ran
    expect(store.steps.get("prep")?.status).toBe("success");
    expect((store.steps.get("after")?.output as Record<string, unknown>).done).toBe(true);
  });

  it("cancels the run without running downstream steps when an approval is rejected", async () => {
    const store = memoryStore();
    let afterCalls = 0;
    const counted = {
      ...EXECUTORS,
      "core.set": async (ctx: Parameters<(typeof EXECUTORS)["core.set"]>[0]) => {
        afterCalls++;
        return EXECUTORS["core.set"](ctx);
      },
    };
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("approve", "core.approval", { message: "Approve?" }),
        node("after", "core.set", { json: '{"done": true}' }),
      ],
      edges: [edge("t", "approve"), edge("approve", "after")],
    };
    const args = { graph, runId: "r4r", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: counted };
    const first = await executeGraph(args);
    expect(first.status).toBe("waiting");
    const waitingStep = store.steps.get("approve")!;
    store.saveStep({ ...waitingStep, status: "success", branch: "rejected", output: { rejected: true, approved: false }, finishedAt: Date.now() });
    const second = await executeGraph(args);
    expect(second.status).toBe("cancelled");
    expect(second.error).toBe("Rejected at approval step.");
    expect(afterCalls).toBe(0);
    expect(store.steps.get("after")).toBeUndefined();
    expect(store.run.status).toBe("cancelled");
  });

  it("retries a failing step and succeeds on a later attempt", async () => {
    const store = memoryStore();
    let attempts = 0;
    const flaky = {
      ...EXECUTORS,
      "core.code": async () => {
        attempts++;
        if (attempts === 1) throw new Error("temporary failure");
        return { output: { recovered: true } };
      },
    };
    const graph: WorkflowGraph = {
      nodes: [node("t", "trigger.manual"), node("c", "core.code", { code: "return {}", retries: 1 })],
      edges: [edge("t", "c")],
    };
    const res = await executeGraph({ graph, runId: "r5", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: flaky });
    expect(res.status).toBe("success");
    expect(attempts).toBe(2);
    const step = store.steps.get("c")!;
    expect(step.attempt).toBe(2);
    expect(step.status).toBe("success");
  });

  it("sends Slack messages with the decrypted credential and reports failures", async () => {
    const store = memoryStore();
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ ok: true, ts: "1700.01" });
    }) as typeof fetch;
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("slack", "slack.send", { credential: "cred_1", channel: "#sales", text: "Lead: {{ $json.message }}" }),
      ],
      edges: [edge("t", "slack")],
    };
    const res = await executeGraph({
      graph,
      runId: "r6",
      orgId: "o",
      workflowId: "w",
      trigger: manualTrigger,
      store,
      getSecret: (id) => (id === "cred_1" ? JSON.stringify({ token: "xoxb-secret" }) : null),
      executors: EXECUTORS,
      fetchImpl,
    });
    expect(res.status).toBe("success");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://slack.com/api/chat.postMessage");
    expect((calls[0].init?.headers as Record<string, string>).authorization).toBe("Bearer xoxb-secret");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ channel: "#sales", text: "Lead: hello world" });
    expect(store.steps.get("slack")?.output).toEqual({ ok: true, channel: "#sales", ts: "1700.01" });
  });

  it("sends Discord webhooks through safeFetch and rejects non-Discord URLs", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ ok: true });
    }) as typeof fetch;
    const run = (webhookUrl: string) =>
      executeGraph({
        graph: {
          nodes: [
            node("t", "trigger.manual"),
            node("discord", "discord.send", { credential: "cred_discord", content: "Lead: {{ $json.message }}" }),
          ],
          edges: [edge("t", "discord")],
        },
        runId: "r-discord",
        orgId: "o",
        workflowId: "w",
        trigger: manualTrigger,
        store: memoryStore(),
        getSecret: (id) => (id === "cred_discord" ? JSON.stringify({ webhookUrl }) : null),
        executors: EXECUTORS,
        fetchImpl,
      });

    const ok = await run("https://discord.com/api/webhooks/123456789/abc_DEF-123");
    expect(ok.status).toBe("success");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://discord.com/api/webhooks/123456789/abc_DEF-123");
    expect(calls[0].init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ content: "Lead: hello world" });

    for (const bad of [
      "https://evil.example/api/webhooks/123456789/abc_DEF-123",
      "https://discord.com.evil.example/api/webhooks/123456789/abc_DEF-123",
      "http://discord.com/api/webhooks/123456789/abc_DEF-123",
      "https://discord.com/api/webhooks/123456789/abc_DEF-123/../../channels/1/messages",
      "https://discord.com/channels/1/messages",
    ]) {
      const res = await run(bad);
      expect(res.status, bad).toBe("error");
      expect(res.error, bad).toMatch(/Discord webhook URL/i);
    }
    expect(calls).toHaveLength(1);
  });

  it("fails clearly when a connector has no credential selected", async () => {
    const store = memoryStore();
    const graph: WorkflowGraph = {
      nodes: [node("t", "trigger.manual"), node("slack", "slack.send", { credential: "", channel: "#sales", text: "hi" })],
      edges: [edge("t", "slack")],
    };
    const res = await executeGraph({ graph, runId: "r7", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: EXECUTORS });
    expect(res.status).toBe("error");
    expect(res.error).toMatch(/connection/i);
  });

  it("calls HTTP endpoints and exposes the parsed JSON to the next step", async () => {
    const store = memoryStore();
    const fetchImpl = (async () => jsonResponse({ title: "Fetched title", count: 3 })) as typeof fetch;
    const graph: WorkflowGraph = {
      nodes: [
        node("t", "trigger.manual"),
        node("http", "core.http", { method: "GET", url: "https://api.example.com/item/{{ $json.message }}", headers: "{}", body: "" }),
        node("out", "core.set", { json: '{"title": "{{ $json.title }}", "seen": "{{ $json._http.status }}"}' }),
      ],
      edges: [edge("t", "http"), edge("http", "out")],
    };
    const res = await executeGraph({ graph, runId: "r8", orgId: "o", workflowId: "w", trigger: manualTrigger, store, getSecret: () => null, executors: EXECUTORS, fetchImpl });
    expect(res.status).toBe("success");
    expect(store.steps.get("out")?.output).toEqual({ title: "Fetched title", count: 3, _http: { status: 200 }, seen: 200 });
  });

  it("refuses cycles before running any step", async () => {
    const store = memoryStore();
    const graph: WorkflowGraph = {
      nodes: [node("a", "core.set"), node("b", "core.set")],
      edges: [edge("a", "b"), edge("b", "a")],
    };
    const res = await executeGraph({ graph, runId: "r9", orgId: "o", workflowId: "w", trigger: { kind: "manual", data: {} }, store, getSecret: () => null, executors: EXECUTORS });
    expect(res.status).toBe("error");
    expect(res.error).toMatch(/cycle/i);
    expect(store.listSteps()).toHaveLength(0);
  });
});
