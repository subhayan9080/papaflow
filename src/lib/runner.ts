import { executeGraph, type EngineStore, type NodeExecutor } from "./engine";
import { EXECUTORS } from "./nodes";
import { getNodeDef, isTriggerNode } from "./node-catalog";
import { createRun, getOrg, getRun, getSecretForCredential, getStep, getWorkflow, listSteps, saveStep, updateRun } from "./db";
import { planAllows, getPlan, type GatedFeature } from "./plans";
import type { Run, TriggerKind, TriggerPayload, Workflow, WorkflowGraph } from "./types";

const dbStore: EngineStore = {
  listSteps,
  saveStep,
  updateRun,
};

const FEATURE_BY_NODE: Record<string, GatedFeature> = {
  "trigger.schedule": "schedules",
  "core.approval": "approvals",
  "ai.agent": "aiBuilder",
  "trigger.chat": "aiBuilder",
};

export function planViolations(graph: WorkflowGraph, plan: string): string[] {
  const problems: string[] = [];
  for (const node of graph.nodes) {
    const feature = FEATURE_BY_NODE[node.type];
    if (feature && !planAllows(plan, feature)) {
      const label = getNodeDef(node.type)?.label ?? node.type;
      const planName = getPlan(plan).name;
      const needed = feature === "schedules" ? "Pro" : "Pro";
      problems.push(`"${node.name}" (${label}) needs the ${needed} plan. ${planName} does not include it.`);
    }
  }
  return Array.from(new Set(problems));
}

export interface StartRunOptions {
  workflow: Workflow;
  plan: string;
  trigger: TriggerKind;
  nodeId?: string;
  data?: Record<string, unknown>;
  executors?: Record<string, NodeExecutor>;
}

export async function startRun(opts: StartRunOptions): Promise<Run> {
  const { workflow } = opts;
  const graph = workflow.graph;
  const triggerNode = resolveTriggerNode(graph, opts.trigger, opts.nodeId);
  let data = opts.data ?? {};
  if (opts.trigger === "manual" && (!opts.data || Object.keys(opts.data).length === 0) && triggerNode) {
    try {
      data = triggerNode.config.sample ? (JSON.parse(String(triggerNode.config.sample)) as Record<string, unknown>) : {};
    } catch {
      throw new Error("Sample payload on the manual trigger is not valid JSON.");
    }
  }
  const trigger: TriggerPayload = { kind: opts.trigger, nodeId: triggerNode?.id, data };
  const run = createRun({
    orgId: workflow.orgId,
    workflowId: workflow.id,
    workflowName: workflow.name,
    workflowVersion: workflow.version,
    trigger: opts.trigger,
    triggerData: data,
  });
  await executeGraph({
    graph,
    runId: run.id,
    orgId: workflow.orgId,
    workflowId: workflow.id,
    trigger,
    store: dbStore,
    getSecret: getSecretForCredential,
    executors: opts.executors ?? EXECUTORS,
    env: process.env,
  });
  return getRun(run.id) ?? run;
}

export function resolveTriggerNode(graph: WorkflowGraph, kind: TriggerKind, nodeId?: string) {
  if (nodeId) {
    const node = graph.nodes.find((n) => n.id === nodeId && isTriggerNode(n.type));
    if (node) return node;
  }
  return graph.nodes.find((n) => n.type === `trigger.${kind}`) ?? null;
}

export async function resumeRun(runId: string, approvalStepNodeId: string, approved: boolean, plan?: string): Promise<Run | null> {
  const run = getRun(runId);
  if (!run || run.status !== "waiting") return null;
  const step = getStep(runId, approvalStepNodeId);
  if (!step || step.status !== "waiting") return null;
  const workflow = getWorkflow(run.workflowId);
  if (!workflow) return null;
  const org = getOrg(run.orgId);
  const effectivePlan = plan ?? org?.plan ?? "starter";
  const violations = planViolations(workflow.graph, effectivePlan);
  if (!approved && violations.length) {
    // allow rejection even when the plan changed
  }
  if (approved && violations.length) throw new Error(violations[0]);

  const baseOutput = (step.output && typeof step.output === "object" ? (step.output as Record<string, unknown>) : {}) as Record<string, unknown>;
  const stepInput = step.input && typeof step.input === "object" ? (step.input as Record<string, unknown>) : {};
  const inputJson = stepInput.json && typeof stepInput.json === "object" ? (stepInput.json as Record<string, unknown>) : {};
  saveStep({
    ...step,
    status: "success",
    branch: approved ? "approved" : "rejected",
    output: approved ? { ...inputJson, ...baseOutput, approved: true } : { rejected: true, approved: false, message: baseOutput.message ?? "" },
    finishedAt: Date.now(),
  });
  await executeGraph({
    graph: workflow.graph,
    runId,
    orgId: run.orgId,
    workflowId: workflow.id,
    trigger: { kind: run.trigger, data: run.triggerData },
    store: dbStore,
    getSecret: getSecretForCredential,
    executors: EXECUTORS,
    env: process.env,
  });
  return getRun(runId);
}

export function checkRunQuota(used: number, plan: string): string | null {
  const limit = getPlan(plan).runLimit;
  if (used >= limit) {
    return `Monthly run limit reached (${used}/${limit} on ${getPlan(plan).name}). Upgrade the plan in Settings to keep running workflows.`;
  }
  return null;
}
