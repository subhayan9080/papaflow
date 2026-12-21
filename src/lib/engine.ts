import { getNodeDef, triggerKindOf } from "./node-catalog";
import type { FlowEdge, FlowNode, RunStatus, RunStep, StepStatus, TriggerPayload, WorkflowGraph } from "./types";

export interface NodeInput {
  json: unknown;
  sources: Record<string, unknown>;
}

export interface NodeExecContext {
  node: FlowNode;
  input: NodeInput;
  run: { id: string; orgId: string; workflowId: string };
  trigger: TriggerPayload;
  attempt: number;
  getSecret: (credentialId: string) => string | null;
  fetchImpl: typeof fetch;
  env: Record<string, string | undefined>;
}

export interface NodeExecResult {
  output: unknown;
  branch?: string;
  pause?: boolean;
}

export type NodeExecutor = (ctx: NodeExecContext) => Promise<NodeExecResult>;

export interface EngineStore {
  listSteps(runId: string): RunStep[];
  saveStep(step: RunStep): void;
  updateRun(runId: string, patch: { status: RunStatus; finishedAt?: number | null; error?: string | null }): void;
}

export interface ExecuteArgs {
  graph: WorkflowGraph;
  runId: string;
  orgId: string;
  workflowId: string;
  trigger: TriggerPayload;
  store: EngineStore;
  getSecret: (credentialId: string) => string | null;
  executors: Record<string, NodeExecutor>;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  maxRetries?: number;
}

export interface ExecuteOutcome {
  status: RunStatus;
  error: string | null;
  output: unknown;
}

export function topologicalOrder(graph: WorkflowGraph): { order: FlowNode[]; cyclic: boolean } {
  const indegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) {
    indegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of graph.edges) {
    if (!indegree.has(e.source) || !indegree.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    indegree.set(e.target, indegree.get(e.target)! + 1);
  }
  const queue = graph.nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
  const order: FlowNode[] = [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  while (queue.length) {
    const id = queue.shift()!;
    order.push(byId.get(id)!);
    for (const next of adj.get(id) ?? []) {
      indegree.set(next, indegree.get(next)! - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (order.length !== graph.nodes.length) {
    const seen = new Set(order.map((n) => n.id));
    return { order: [...order, ...graph.nodes.filter((n) => !seen.has(n.id))], cyclic: true };
  }
  return { order, cyclic: false };
}

function entryNodeIds(graph: WorkflowGraph, trigger: TriggerPayload): Set<string> {
  const ids = new Set<string>();
  if (trigger.nodeId) {
    const node = graph.nodes.find((n) => n.id === trigger.nodeId);
    if (node) ids.add(node.id);
    return ids;
  }
  for (const n of graph.nodes) {
    if (triggerKindOf(n.type) === trigger.kind) ids.add(n.id);
  }
  if (ids.size > 0) return ids;
  const hasTarget = new Set(graph.edges.map((e) => e.target));
  for (const n of graph.nodes) {
    if (!hasTarget.has(n.id)) ids.add(n.id);
  }
  return ids;
}

function isResolved(status: StepStatus | undefined): boolean {
  return status === "success" || status === "skipped" || status === "error";
}

export async function executeGraph(args: ExecuteArgs): Promise<ExecuteOutcome> {
  const { graph, runId, orgId, workflowId, trigger, store } = args;
  const fetchImpl = args.fetchImpl ?? fetch;
  const env = args.env ?? {};
  const maxRetries = args.maxRetries ?? 2;
  const { order, cyclic } = topologicalOrder(graph);

  if (cyclic) {
    store.updateRun(runId, { status: "error", finishedAt: Date.now(), error: "Workflow contains a cycle. Remove the loop and run again." });
    return { status: "error", error: "Workflow contains a cycle.", output: null };
  }

  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, FlowEdge[]>();
  for (const n of graph.nodes) incoming.set(n.id, []);
  for (const e of graph.edges) {
    if (incoming.has(e.target) && nodesById.has(e.source)) incoming.get(e.target)!.push(e);
  }
  const entries = entryNodeIds(graph, trigger);
  const seqIndex = new Map(order.map((n, i) => [n.id, i]));

  const save = (step: RunStep) => {
    store.saveStep(step);
  };

  const runNode = async (node: FlowNode, stepMap: Map<string, RunStep>): Promise<{ ok: boolean; error?: string }> => {
    const def = getNodeDef(node.type);
    const executor = args.executors[node.type];
    const existing = stepMap.get(node.id);
    if (existing && (existing.status === "success" || existing.status === "skipped" || existing.status === "waiting")) {
      return { ok: true };
    }
    if (!def || !executor) {
      const message = `Unknown node type: ${node.type}`;
      save({
        id: `${runId}:${node.id}`,
        runId,
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        status: "error",
        attempt: 1,
        seq: seqIndex.get(node.id) ?? 0,
        branch: null,
        input: null,
        output: null,
        error: message,
        startedAt: Date.now(),
        finishedAt: Date.now(),
      });
      return { ok: false, error: message };
    }

    const edges = incoming.get(node.id) ?? [];
    const sources: Record<string, unknown> = {};
    let primary: unknown = undefined;
    for (const e of edges) {
      const srcStep = stepMap.get(e.source);
      if (!srcStep || srcStep.status !== "success") continue;
      const srcDef = getNodeDef(nodesById.get(e.source)!.type);
      const branching = (srcDef?.outputs.length ?? 0) > 1;
      const edgeActive = !branching || (e.sourceHandle ?? "true") === srcStep.branch;
      if (!edgeActive) continue;
      sources[e.source] = srcStep.output;
      primary = srcStep.output;
    }
    const input: NodeInput = {
      json: entries.has(node.id) ? trigger.data : (primary ?? trigger.data),
      sources,
    };

    const configuredRetries = Number((node.config as Record<string, unknown>)?.retries ?? 0);
    const retries = Math.max(0, Math.min(maxRetries, Number.isFinite(configuredRetries) ? configuredRetries : 0));
    let lastError = "";
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      const startedAt = Date.now();
      save({
        id: `${runId}:${node.id}`,
        runId,
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        status: "running",
        attempt,
        seq: seqIndex.get(node.id) ?? 0,
        branch: null,
        input: { json: input.json, sources: Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, v])) },
        output: null,
        error: null,
        startedAt,
        finishedAt: null,
      });
      try {
        const result = await executor({
          node,
          input,
          run: { id: runId, orgId, workflowId },
          trigger,
          attempt,
          getSecret: args.getSecret,
          fetchImpl,
          env,
        });
        const finished: RunStep = {
          id: `${runId}:${node.id}`,
          runId,
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          status: result.pause ? "waiting" : "success",
          attempt,
          seq: seqIndex.get(node.id) ?? 0,
          branch: result.branch ?? null,
          input: { json: input.json, sources },
          output: result.output ?? null,
          error: null,
          startedAt,
          finishedAt: result.pause ? null : Date.now(),
        };
        save(finished);
        stepMap.set(node.id, finished);
        return { ok: true };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        const failed: RunStep = {
          id: `${runId}:${node.id}`,
          runId,
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          status: "error",
          attempt,
          seq: seqIndex.get(node.id) ?? 0,
          branch: null,
          input: { json: input.json, sources },
          output: null,
          error: lastError,
          startedAt,
          finishedAt: Date.now(),
        };
        save(failed);
        stepMap.set(node.id, failed);
        if (attempt <= retries) {
          await new Promise((r) => setTimeout(r, 250 * attempt));
        }
      }
    }
    return { ok: false, error: lastError };
  };

  let progressed = true;
  let passes = 0;
  while (progressed && passes < graph.nodes.length + 2) {
    passes++;
    progressed = false;
    const steps = store.listSteps(runId);
    const stepMap = new Map(steps.map((s) => [s.nodeId, s]));
    const rejected = steps.find(
      (s) => s.status === "success" && s.output && typeof s.output === "object" && (s.output as Record<string, unknown>).rejected === true,
    );
    if (rejected) {
      store.updateRun(runId, { status: "cancelled", finishedAt: Date.now(), error: "Rejected at approval step." });
      return { status: "cancelled", error: "Rejected at approval step.", output: rejected.output };
    }

    for (const node of order) {
      const existing = stepMap.get(node.id);
      if (existing && (existing.status === "success" || existing.status === "skipped" || existing.status === "waiting")) continue;

      const edges = incoming.get(node.id) ?? [];
      if (entries.has(node.id)) {
        const res = await runNode(node, stepMap);
        if (!res.ok) {
          store.updateRun(runId, { status: "error", finishedAt: Date.now(), error: `${node.name}: ${res.error}` });
          return { status: "error", error: res.error ?? "Node failed", output: null };
        }
        const step = stepMap.get(node.id);
        if (step?.status === "waiting") {
          store.updateRun(runId, { status: "waiting", finishedAt: null, error: null });
          return { status: "waiting", error: null, output: step.output };
        }
        progressed = true;
        continue;
      }

      if (edges.length === 0) continue;
      const allResolved = edges.every((e) => isResolved(stepMap.get(e.source)?.status));
      if (!allResolved) continue;

      let active = 0;
      for (const e of edges) {
        const srcStep = stepMap.get(e.source);
        if (!srcStep || srcStep.status !== "success") continue;
        const srcDef = getNodeDef(nodesById.get(e.source)!.type);
        const branching = (srcDef?.outputs.length ?? 0) > 1;
        const edgeActive = !branching || (e.sourceHandle ?? "true") === srcStep.branch;
        if (edgeActive) active++;
      }

      if (active === 0) {
        const skipped: RunStep = {
          id: `${runId}:${node.id}`,
          runId,
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          status: "skipped",
          attempt: 0,
          seq: seqIndex.get(node.id) ?? 0,
          branch: null,
          input: null,
          output: null,
          error: null,
          startedAt: Date.now(),
          finishedAt: Date.now(),
        };
        save(skipped);
        stepMap.set(node.id, skipped);
        progressed = true;
        continue;
      }

      const res = await runNode(node, stepMap);
      if (!res.ok) {
        store.updateRun(runId, { status: "error", finishedAt: Date.now(), error: `${node.name}: ${res.error}` });
        return { status: "error", error: res.error ?? "Node failed", output: null };
      }
      progressed = true;
      const step = stepMap.get(node.id);
      if (step?.status === "waiting") {
        store.updateRun(runId, { status: "waiting", finishedAt: null, error: null });
        return { status: "waiting", error: null, output: step.output };
      }
    }
  }

  const finalSteps = store.listSteps(runId);
  const waiting = finalSteps.find((s) => s.status === "waiting");
  if (waiting) {
    store.updateRun(runId, { status: "waiting", finishedAt: null, error: null });
    return { status: "waiting", error: null, output: waiting.output };
  }
  const rejected = finalSteps.find(
    (s) => s.status === "success" && s.output && typeof s.output === "object" && (s.output as Record<string, unknown>).rejected === true,
  );
  if (rejected) {
    store.updateRun(runId, { status: "cancelled", finishedAt: Date.now(), error: "Rejected at approval step." });
    return { status: "cancelled", error: "Rejected at approval step.", output: rejected.output };
  }
  const succeeded = finalSteps.filter((s) => s.status === "success");
  const lastOutput = succeeded.length ? succeeded[succeeded.length - 1].output : null;
  store.updateRun(runId, { status: "success", finishedAt: Date.now(), error: null });
  return { status: "success", error: null, output: lastOutput };
}
