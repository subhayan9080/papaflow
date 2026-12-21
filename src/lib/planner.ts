import { aiProviderName, chatComplete } from "./ai";
import { defaultConfig, getNodeDef, NODE_TYPES } from "./node-catalog";
import { sanitizeGraph } from "./validate";
import type { FlowEdge, FlowNode, TriggerKind, WorkflowGraph } from "./types";

export interface PlannerResult {
  name: string;
  description: string;
  graph: WorkflowGraph;
  reply: string;
  source: "ai" | "rules";
}

function node(id: string, type: string, name: string, x: number, y: number, config: Record<string, unknown> = {}): FlowNode {
  return { id, type, name, position: { x, y }, config: { ...defaultConfig(type), ...config } };
}

function chain(nodes: FlowNode[], branchAfter?: Record<string, string>): FlowEdge[] {
  const edges: FlowEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const handle = branchAfter?.[nodes[i].id] ?? null;
    edges.push({ id: `${nodes[i].id}->${nodes[i + 1].id}`, source: nodes[i].id, sourceHandle: handle, target: nodes[i + 1].id, targetHandle: null });
  }
  return edges;
}

export function ruleBasedPlan(prompt: string): PlannerResult {
  const text = prompt.toLowerCase();
  const url = prompt.match(/https?:\/\/[^\s"')]+/i)?.[0];

  let triggerType: TriggerKind = "manual";
  if (/\b(webhook|incoming|post request|from stripe|from github|external)\b/.test(text)) triggerType = "webhook";
  else if (/\b(every|daily|hourly|weekly|weekday|schedule|cron|morning|9am|9:00)\b/.test(text)) triggerType = "schedule";
  else if (/\b(chat|chatbot|assistant)\b/.test(text)) triggerType = "chat";
  else if (/\b(form|lead|signup|sign up|intake|contact|request|onboard|ticket|refund|demo)\b/.test(text)) triggerType = "form";

  const subjectMatch = prompt.match(/\b(?:on|about|for)\s+(?:a\s+|an\s+|every\s+|new\s+|incoming\s+)?([a-z][a-z\s]{2,32}?)(?:\s+(?:form|submission|request|ticket|signup|webhook|when|and|that|to)\b|[.,]|$)/i);
  const subject = subjectMatch?.[1]?.trim() || (triggerType === "form" ? "request" : "event");

  const nodes: FlowNode[] = [];
  let x = 0;
  const add = (type: string, name: string, config: Record<string, unknown> = {}, y = 140) => {
    const id = type.replace(/\./g, "_");
    const existing = nodes.filter((n) => n.id === id).length;
    const finalId = existing ? `${id}_${existing + 1}` : id;
    const n = node(finalId, type, name, x, y, config);
    nodes.push(n);
    x += 270;
    return n;
  };

  if (triggerType === "form") {
    add("trigger.form", `${subject[0].toUpperCase()}${subject.slice(1)} form`, {
      title: `${subject[0].toUpperCase()}${subject.slice(1)}`,
      description: "Submitted through the hosted form.",
      fields: JSON.stringify(
        [
          { key: "name", label: "Name", type: "text" },
          { key: "email", label: "Work email", type: "email" },
          { key: "request", label: "Details", type: "textarea" },
        ],
        null,
        2,
      ),
    });
  } else if (triggerType === "schedule") {
    const cronExpr = /weekday/.test(text) ? "0 9 * * 1-5" : /hour/.test(text) ? "0 * * * *" : /weekly/.test(text) ? "0 9 * * 1" : "0 9 * * *";
    add("trigger.schedule", "Schedule", { cron: cronExpr, timezone: "UTC" });
  } else if (triggerType === "chat") {
    add("trigger.chat", "Chat page", { welcome: "Hi! Ask me anything." });
  } else if (triggerType === "webhook") {
    add("trigger.webhook", "Webhook", {});
  } else {
    add("trigger.manual", "Manual trigger", {});
  }

  const branchAfter: Record<string, string> = {};
  let hasStep = false;

  const threshold = prompt.match(/(?:more than|greater than|over|above|>=|>)\s*\$?(\d+(?:\.\d+)?)/i)?.[1];
  if (threshold) {
    const ifNode = add("core.if", `Amount over ${threshold}?`, { left: "{{ $json.amount ?? $json.budget ?? $json.total }}", operator: "greater_than", right: threshold });
    branchAfter[ifNode.id] = "true";
    hasStep = true;
  } else if (/\b(if|when|check|only when)\b/.test(text) && !node_is_trigger_only(text)) {
    const check = add("core.if", "Condition", { left: "{{ $json.request ?? $json.message }}", operator: "exists", right: "" });
    branchAfter[check.id] = "true";
    hasStep = true;
  }

  if (url) {
    const method = /\b(post|create|send)\b/.test(text) ? "POST" : "GET";
    add("core.http", "HTTP request", { method, url, body: method === "POST" ? "{{ $json }}" : "" });
    hasStep = true;
  }
  if (/\b(ai|summar\w*|classif\w*|draft|reply|answer|agent|llm|gpt|respond)\b/.test(text)) {
    add("ai.agent", "AI Agent", {
      system: "You are a concise operations assistant. Answer in plain text.",
      prompt: "{{ $json.request ?? $json.message ?? $json.body ?? $json.subject }}",
    });
    hasStep = true;
  }
  if (/\bapprov\w*|\bmanager\b/.test(text)) {
    add("core.approval", "Approval", { message: "Approve: {{ $json.request ?? $json.message ?? 'continue this run' }}" });
    hasStep = true;
  }
  if (/\b(code|transform|uppercase|calculate|compute|score)\b/.test(text)) {
    add("core.code", "Code", {
      code: "return {\n  ...$json,\n  processedAt: new Date().toISOString(),\n};",
    });
    hasStep = true;
  }
  if (/\bslack\b/.test(text)) {
    const channel = prompt.match(/#[a-z0-9-_]+/i)?.[0] ?? "#general";
    add("slack.send", "Slack message", { channel, text: "{{ $json.text ?? $json.message ?? $json.request ?? 'Update from PapaFlow' }}" });
    hasStep = true;
  }
  if (/\bdiscord\b/.test(text)) {
    add("discord.send", "Discord message", { content: "{{ $json.text ?? $json.message ?? $json.request ?? 'Update from PapaFlow' }}" });
    hasStep = true;
  }
  if (/\btelegram\b/.test(text)) {
    add("telegram.send", "Telegram message", { text: "{{ $json.text ?? $json.message ?? $json.request ?? 'Update from PapaFlow' }}" });
    hasStep = true;
  }
  if (/\bnotion\b/.test(text)) {
    add("notion.create_page", "Notion page", { title: "{{ $json.title ?? $json.name ?? 'New entry' }}", content: "{{ $json.request ?? $json.message ?? '' }}" });
    hasStep = true;
  }
  if (/\bstripe\b/.test(text)) {
    add("stripe.create_customer", "Stripe customer", {});
    hasStep = true;
  }
  if (/\bgithub\b/.test(text) && /\b(issue|bug)\b/.test(text)) {
    add("github.create_issue", "GitHub issue", {});
    hasStep = true;
  }
  if (/\b(email|resend|welcome|notify by mail)\b/.test(text)) {
    add("resend.send_email", "Send email", { subject: "Update: {{ $json.subject ?? 'Your request' }}", html: "<p>{{ $json.text ?? $json.message ?? $json.request }}</p>" });
    hasStep = true;
  }
  if (/\bairtable\b/.test(text)) {
    add("airtable.create_record", "Airtable record", {});
    hasStep = true;
  }
  if (/\bchatbot\b|\breply\b/.test(text) && triggerType === "chat") {
    add("core.set", "Shape reply", { json: '{\n  "reply": "{{ $json.text ?? $json.message }}"\n}' });
    hasStep = true;
  }
  if (!hasStep) {
    add("core.set", "Prepare data", { json: '{\n  "receivedAt": "{{ $now }}",\n  "summary": "{{ $json.title ?? $json.name ?? $json.message ?? \'New item\' }}"\n}' });
  }

  const triggerNode = nodes[0];
  const triggerLabel = getNodeDef(triggerNode.type)?.label ?? "trigger";
  const stepLabels = nodes.slice(1).map((n) => n.name);
  const name = `${subject[0].toUpperCase()}${subject.slice(1)} → ${stepLabels.slice(0, 2).join(" → ").slice(0, 44)}`;
  return {
    name: name.slice(0, 70),
    description: prompt.slice(0, 180),
    graph: { nodes, edges: chain(nodes, branchAfter) },
    reply: `Built a ${nodes.length}-step workflow from your description: ${triggerLabel} → ${stepLabels.join(" → ")}. Review it on the canvas, connect any app credentials, then save and publish.`,
    source: "rules",
  };
}

function node_is_trigger_only(text: string): boolean {
  return /^when (a |an |the )?[a-z\s]+(is submitted|submits|comes in|arrives)\b/.test(text) && !/then|send|post|email|notify|create/.test(text);
}

function buildSystemPrompt(): string {
  const catalog = NODE_TYPES.map((n) => {
    const fields = n.fields.map((f) => `${f.key}${f.options ? `:${f.options.map((o) => o.value).join("|")}` : ""}`).join(", ");
    return `- ${n.type} (${n.category}) outputs=[${n.outputs.map((o) => o.id).join(",")}] fields={${fields}}`;
  }).join("\n");
  return `You design workflow automations for PapaFlow, an n8n-style automation platform.
Return ONLY a JSON object, no markdown fence, with this shape:
{"name": string, "description": string, "reply": string, "graph": {"nodes":[{"id":string,"type":string,"name":string,"position":{"x":number,"y":number},"config":{...}}],"edges":[{"id":string,"source":string,"sourceHandle":string|null,"target":string}]}}
Rules:
- Exactly one trigger node (trigger.*) as the first node.
- Positions flow left to right: x starts at 0 and grows 270 per step, y around 140; branch targets offset by 220 in y.
- Edges from core.if must set sourceHandle to "true" or "false".
- Use only these node types and only the listed config keys:
${catalog}
- Use {{ $json.field }} templates inside config strings.
- Keep workflows to 3-7 nodes, relevant to the request.
- "reply" is a two sentence summary for the user.`;
}

export function extractJsonBlock(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("No JSON found in model response.");
  return JSON.parse(candidate.slice(start, end + 1));
}

export async function planWorkflow(prompt: string, opts: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> } = {}): Promise<PlannerResult> {
  const clean = prompt.trim();
  if (!clean) throw new Error("Describe the workflow you want to build.");
  const env = opts.env ?? process.env;
  if (aiProviderName(env)) {
    try {
      const { text } = await chatComplete(
        [
          { role: "system", content: buildSystemPrompt() },
          { role: "user", content: clean },
        ],
        { preference: "fast", fetchImpl: opts.fetchImpl, env },
      );
      const parsed = extractJsonBlock(text) as Record<string, unknown>;
      const graph = sanitizeGraph(parsed.graph);
      if (!graph.nodes.length) throw new Error("Model returned an empty graph.");
      return {
        name: String(parsed.name ?? "AI built workflow").slice(0, 70),
        description: String(parsed.description ?? clean).slice(0, 180),
        graph,
        reply: String(parsed.reply ?? "Built your workflow. Review it on the canvas, connect credentials, then save.").slice(0, 400),
        source: "ai",
      };
    } catch (err) {
      const fallback = ruleBasedPlan(clean);
      fallback.reply = `The AI provider call failed (${err instanceof Error ? err.message : "unknown error"}), so I used the built-in planner instead. ${fallback.reply}`;
      return fallback;
    }
  }
  return ruleBasedPlan(clean);
}
