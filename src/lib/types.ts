export type PlanId = "starter" | "pro" | "scale";

export type TriggerKind = "manual" | "webhook" | "schedule" | "form" | "chat";

export const TRIGGER_KINDS: TriggerKind[] = ["manual", "webhook", "schedule", "form", "chat"];

export interface FlowNode {
  id: string;
  type: string;
  name: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}

export interface FlowEdge {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
}

export interface WorkflowGraph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export type WorkflowStatus = "draft" | "published";

export interface Workflow {
  id: string;
  orgId: string;
  name: string;
  description: string;
  graph: WorkflowGraph;
  status: WorkflowStatus;
  version: number;
  webhookId: string | null;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export type RunStatus = "running" | "success" | "error" | "waiting" | "cancelled";
export type StepStatus = "running" | "success" | "error" | "skipped" | "waiting";

export interface TriggerPayload {
  kind: TriggerKind;
  nodeId?: string;
  data: Record<string, unknown>;
}

export interface RunStep {
  id: string;
  runId: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  status: StepStatus;
  attempt: number;
  seq: number;
  branch: string | null;
  input: unknown;
  output: unknown;
  error: string | null;
  startedAt: number;
  finishedAt: number | null;
}

export interface Run {
  id: string;
  orgId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  status: RunStatus;
  trigger: TriggerKind;
  triggerData: Record<string, unknown>;
  startedAt: number;
  finishedAt: number | null;
  error: string | null;
}

export interface RunWithSteps extends Run {
  steps: RunStep[];
  graph: WorkflowGraph | null;
}

export interface Credential {
  id: string;
  orgId: string;
  name: string;
  type: string;
  createdAt: number;
}

export interface Org {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  createdAt: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: number;
}

export interface Member {
  userId: string;
  email: string;
  name: string;
  role: string;
  createdAt: number;
}

export interface Schedule {
  id: string;
  workflowId: string;
  orgId: string;
  nodeId: string;
  cron: string;
  timezone: string;
  nextRunAt: number;
  enabled: boolean;
}
