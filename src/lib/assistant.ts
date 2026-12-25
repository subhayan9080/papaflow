import { aiProviderName, chatComplete } from "./ai";
import { credentialTypeDef, getNodeDef, NODE_TYPES, summarizeNode, type NodeCategory } from "./node-catalog";
import { extractJsonBlock } from "./planner";
import { topologicalOrder } from "./engine";
import { sanitizeGraph } from "./validate";
import type { FlowNode, WorkflowGraph } from "./types";

export type AssistantRole = "user" | "assistant";

export interface AssistantTurn {
  role: AssistantRole;
  content: string;
}

export interface CredentialLike {
  type: string;
}

export interface MissingConnection {
  key: string;
  type: string;
  label: string;
  nodeId: string;
  nodeName: string;
}

export interface PlanBranch {
  label: string;
  targetName: string;
}

export interface PlanStep {
  id: string;
  name: string;
  type: string;
  typeLabel: string;
  category: NodeCategory;
  kind: "trigger" | "step" | "condition";
  summary: string;
  branches: PlanBranch[];
  missing: string[];
}

export interface AssistantQuestion {
  kind: "question";
  question: string;
  options: string[];
  reply: string;
  provider: string;
}

export interface AssistantPlan {
  kind: "plan";
  name: string;
  description: string;
  reply: string;
  graph: WorkflowGraph;
  steps: PlanStep[];
  missingConnections: MissingConnection[];
  provider: string;
}

export type AssistantResult = AssistantQuestion | AssistantPlan;

export const MAX_TURNS = 16;
export const MAX_TURN_CHARS = 6000;

export class AssistantError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "AssistantError";
    this.status = status;
  }
}

export function normalizeAssistantMessages(raw: unknown): AssistantTurn[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new AssistantError("Describe the workflow you want to build.", 400);
  }
  if (raw.length > MAX_TURNS) {
    throw new AssistantError("This conversation is too long. Start over with a short description.", 400);
  }
  const turns: AssistantTurn[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") throw new AssistantError("Invalid conversation history.", 400);
    const r = item as Record<string, unknown>;
    if (r.role !== "user" && r.role !== "assistant") throw new AssistantError("Invalid conversation role.", 400);
    if (typeof r.content !== "string") throw new AssistantError("Invalid message content.", 400);
    const content = r.content.trim();
    if (!content) throw new AssistantError("Messages cannot be empty.", 400);
    if (content.length > MAX_TURN_CHARS) {
      throw new AssistantError(`Keep each message under ${MAX_TURN_CHARS} characters.`, 400);
    }
    turns.push({ role: r.role, content });
  }
  if (turns[turns.length - 1].role !== "user") {
    throw new AssistantError("The last message must be from you.", 400);
  }
  return turns;
}

function requiredCredentialTypes(node: FlowNode): string[] {
  const def = getNodeDef(node.type);
  if (!def) return [];
  const types: string[] = [];
  for (const field of def.fields) {
    if (field.type !== "credential" || !field.credentialType) continue;
    if (/optional/i.test(field.label)) continue;
    if (!types.includes(field.credentialType)) types.push(field.credentialType);
  }
  return types;
}

export function findMissingConnections(graph: WorkflowGraph, credentials: CredentialLike[]): MissingConnection[] {
  const have = new Set(credentials.map((c) => c.type));
  const missing: MissingConnection[] = [];
  for (const node of graph.nodes) {
    for (const type of requiredCredentialTypes(node)) {
      if (have.has(type)) continue;
      missing.push({
        key: `${type}:${node.id}`,
        type,
        label: credentialTypeDef(type)?.label ?? type,
        nodeId: node.id,
        nodeName: node.name,
      });
    }
  }
  return missing;
}

export function buildPlanSteps(graph: WorkflowGraph, missing: MissingConnection[]): PlanStep[] {
  const { order } = topologicalOrder(graph);
  const nameById = new Map(graph.nodes.map((n) => [n.id, n.name]));
  const missingByNode = new Map<string, string[]>();
  for (const m of missing) {
    missingByNode.set(m.nodeId, [...(missingByNode.get(m.nodeId) ?? []), m.label]);
  }

  const steps: PlanStep[] = order.map((node) => {
    const def = getNodeDef(node.type);
    const isTrigger = def?.category === "trigger";
    const isCondition = node.type === "core.if" || graph.edges.some((e) => e.source === node.id && e.sourceHandle);
    const branches: PlanBranch[] = isCondition
      ? graph.edges
          .filter((e) => e.source === node.id)
          .map((e) => ({
            label: e.sourceHandle === "true" ? "When true" : e.sourceHandle === "false" ? "When false" : e.sourceHandle ? `If ${e.sourceHandle}` : "Next",
            targetName: nameById.get(e.target) ?? e.target,
          }))
      : [];
    return {
      id: node.id,
      name: node.name,
      type: node.type,
      typeLabel: def?.label ?? node.type,
      category: def?.category ?? "core",
      kind: isTrigger ? "trigger" : isCondition ? "condition" : "step",
      summary: String(summarizeNode(node) ?? "").slice(0, 140),
      branches,
      missing: missingByNode.get(node.id) ?? [],
    };
  });

  const triggers = steps.filter((s) => s.kind === "trigger");
  return [...triggers, ...steps.filter((s) => s.kind !== "trigger")];
}

function buildAssistantSystemPrompt(): string {
  const catalog = NODE_TYPES.map((n) => {
    const fields = n.fields.map((f) => `${f.key}${f.options ? `:${f.options.map((o) => o.value).join("|")}` : ""}`).join(", ");
    return `- ${n.type} (${n.category}) outputs=[${n.outputs.map((o) => o.id).join(",")}] fields={${fields}}`;
  }).join("\n");

  return `You are PapaFlow's workflow assistant. You help a user turn a plain-English description of an automation into a workflow they can approve on a canvas.

You receive the whole conversation so far (user and assistant turns). Decide one of two things:
1. If essential details are genuinely missing, ask ONE short clarifying question.
2. Otherwise return a complete plan.

When to ask a question (kind "question"):
- Ask only when you cannot design the automation without more information, and only about ONE thing at a time.
- Missing details that matter: what starts the workflow (form, webhook, schedule, chat, manual); the destination app or channel (for example which Slack channel, which email recipient, which Airtable table); or what a condition compares when the user mentions branching without a clear rule.
- Do not ask if the user already gave a trigger and at least one action with a destination or recipient. Sensible defaults for channels, subjects and field mappings are fine — choose them and include them in the plan.
- When the user is answering your previous question, or asked for changes to a plan you already proposed, return a plan (do not ask again unless a new essential detail is missing).
- Never ask for API keys or passwords. PapaFlow checks connections itself.
- "options" holds 2 to 4 short answers the user can tap, when natural. "reply" is one short sentence; "question" is the question itself.

When you have enough detail (kind "plan"):
- Return a graph with 1-7 nodes that is directly runnable on PapaFlow's canvas.
- Exactly one trigger node (trigger.*) starts the workflow. Every other node must be reachable by edges from it.
- Positions flow left to right: x starts at 0 and grows 260-280 per step, y around 140; branch targets offset by 200 in y.
- Edges out of core.if MUST set sourceHandle to "true" or "false".
- Use only the node types and config keys listed below. Use {{ $json.field }} templates inside config strings.
- Do not invent app nodes that are not listed (there is no Google Sheets node; use airtable.create_record, resend.send_email, slack.send, etc.).
- "name" is a short workflow title (max 70 characters). "description" is one sentence. "reply" is one or two sentences telling the user what the plan does.

Return ONLY one JSON object, with no markdown fence and no prose outside the JSON:
For a question:
{"kind":"question","reply":string,"question":string,"options":[string,...]}
For a plan:
{"kind":"plan","reply":string,"name":string,"description":string,"graph":{"nodes":[{"id":string,"type":string,"name":string,"position":{"x":number,"y":number},"config":{...}}],"edges":[{"id":string,"source":string,"sourceHandle":string|null,"target":string}]}}

Available node types and config keys:
${catalog}`;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseQuestion(parsed: Record<string, unknown>, provider: string): AssistantQuestion {
  const question = cleanText(parsed.question, 280);
  if (!question) throw new AssistantError("The AI returned an empty question. Try again, or describe what should trigger the workflow and what it should do.", 502);
  const options = Array.isArray(parsed.options)
    ? parsed.options
        .filter((o): o is string => typeof o === "string")
        .map((o) => o.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 4)
    : [];
  const reply = cleanText(parsed.reply, 400) || "I need one detail before I can plan this.";
  return { kind: "question", question, options, reply, provider };
}

function parsePlan(
  parsed: Record<string, unknown>,
  credentials: CredentialLike[],
  provider: string,
  fallbackDescription: string,
): AssistantPlan {
  let graph: WorkflowGraph;
  try {
    graph = sanitizeGraph(parsed.graph);
  } catch (err) {
    throw new AssistantError(
      `The AI returned a plan I couldn't use (${err instanceof Error ? err.message : "invalid graph"}). Try again, or describe the trigger and the action in one sentence.`,
      502,
    );
  }
  if (!graph.nodes.length) {
    throw new AssistantError("The AI returned an empty plan. Try describing what should trigger it and what it should do.", 502);
  }
  const hasTrigger = graph.nodes.some((n) => getNodeDef(n.type)?.category === "trigger");
  if (!hasTrigger) {
    throw new AssistantError("The AI plan had no trigger, so nothing could start it. Try again and say what should start the workflow.", 502);
  }
  const missingConnections = findMissingConnections(graph, credentials);
  const steps = buildPlanSteps(graph, missingConnections);
  return {
    kind: "plan",
    name: cleanText(parsed.name, 70) || "AI built workflow",
    description: cleanText(parsed.description, 180) || fallbackDescription.slice(0, 180),
    reply: cleanText(parsed.reply, 400) || "Here is the plan. Review the trigger and steps before I create anything.",
    graph,
    steps,
    missingConnections,
    provider,
  };
}

export async function runAssistant(
  turns: AssistantTurn[],
  opts: { credentials?: CredentialLike[]; fetchImpl?: typeof fetch; env?: Record<string, string | undefined> } = {},
): Promise<AssistantResult> {
  const env = opts.env ?? process.env;
  const provider = aiProviderName(env);
  if (!provider) {
    throw new AssistantError(
      "The AI assistant isn't connected to this server yet. Add an OPENAI_API_KEY (or ANTHROPIC_API_KEY, OPENROUTER_API_KEY or GEMINI_API_KEY) to the environment, then try again. Your description is still here.",
      503,
    );
  }

  const lastUser = [...turns].reverse().find((t) => t.role === "user");
  const history = turns.slice(-10).map((t) => ({ role: t.role, content: t.content }));

  let text: string;
  try {
    const result = await chatComplete(
      [{ role: "system", content: buildAssistantSystemPrompt() }, ...history],
      { preference: "fast", fetchImpl: opts.fetchImpl, env },
    );
    text = result.text;
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Unknown provider error";
    if (/no ai provider key/i.test(raw)) {
      throw new AssistantError(
        "The AI assistant isn't connected to this server yet. Add an OPENAI_API_KEY (or ANTHROPIC_API_KEY, OPENROUTER_API_KEY or GEMINI_API_KEY) to the environment, then try again. Your description is still here.",
        503,
      );
    }
    throw new AssistantError(
      `The AI request failed: ${raw.slice(0, 200)}. Your description is still here — try again in a moment.`,
      502,
    );
  }

  let parsed: Record<string, unknown>;
  try {
    const raw = extractJsonBlock(text);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Expected a JSON object.");
    parsed = raw as Record<string, unknown>;
  } catch {
    throw new AssistantError("The AI returned a reply I couldn't read. Try again, or describe the trigger and the action in one sentence.", 502);
  }

  const kind = typeof parsed.kind === "string" ? parsed.kind : parsed.graph ? "plan" : parsed.question ? "question" : "";
  if (kind === "question") return parseQuestion(parsed, provider);
  if (kind === "plan") return parsePlan(parsed, opts.credentials ?? [], provider, lastUser?.content ?? "");
  throw new AssistantError("The AI returned an unexpected response. Try again, or describe the trigger and the action in one sentence.", 502);
}
