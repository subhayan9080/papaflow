import { defaultConfig } from "./node-catalog";
import type { FlowEdge, FlowNode, WorkflowGraph } from "./types";

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  featured?: boolean;
  graph: WorkflowGraph;
}

function n(id: string, type: string, name: string, x: number, y: number, config: Record<string, unknown> = {}): FlowNode {
  return { id, type, name, position: { x, y }, config: { ...defaultConfig(type), ...config } };
}

function e(source: string, target: string, sourceHandle?: string): FlowEdge {
  return { id: `${source}->${target}${sourceHandle ? `:${sourceHandle}` : ""}`, source, sourceHandle: sourceHandle ?? null, target, targetHandle: null };
}

export const TEMPLATES: WorkflowTemplate[] = [
  {
    id: "lead-intake",
    name: "Lead intake and routing",
    description: "Score every form submission, send hot leads to Slack and Airtable, and nurture the rest by email.",
    category: "Sales",
    featured: true,
    graph: {
      nodes: [
        n("form", "trigger.form", "Lead form", 0, 160, {
          title: "Book a demo",
          description: "Tell us about your team and budget. We reply within one business day.",
          fields: JSON.stringify(
            [
              { key: "name", label: "Full name", type: "text" },
              { key: "email", label: "Work email", type: "email" },
              { key: "company", label: "Company", type: "text" },
              { key: "budget", label: "Monthly budget (USD)", type: "number" },
              { key: "notes", label: "What are you automating?", type: "textarea" },
            ],
            null,
            2,
          ),
        }),
        n("score", "core.code", "Score lead", 260, 160, {
          code: "const budget = Number($json.budget ?? 0);\nconst score = Math.round(budget / 100) + (String($json.notes ?? '').length > 40 ? 10 : 0);\nreturn { ...$json, score, tier: score > 50 ? 'hot' : 'warm' };",
        }),
        n("hot", "core.if", "Hot lead?", 520, 160, { left: "{{ $json.score }}", operator: "greater_than", right: "50" }),
        n("slack", "slack.send", "Alert sales", 800, 40, {
          channel: "#sales-leads",
          text: "Hot lead: {{ $json.name }} ({{ $json.company }}) budget ${{ $json.budget }}, score {{ $json.score }}",
        }),
        n("crm", "airtable.create_record", "Save to pipeline", 1080, 40, {
          table: "Leads",
          fields: '{\n  "Name": "{{ $json.name }}",\n  "Email": "{{ $json.email }}",\n  "Company": "{{ $json.company }}",\n  "Score": "{{ $json.score }}"\n}',
        }),
        n("nurture", "resend.send_email", "Send nurture email", 800, 280, {
          subject: "Thanks for booking a demo, {{ $json.name }}",
          html: "<p>Hi {{ $json.name }},</p><p>Thanks for reaching out. We will review your notes and get back to you shortly.</p>",
        }),
      ],
      edges: [e("form", "score"), e("score", "hot"), e("hot", "slack", "true"), e("slack", "crm"), e("hot", "nurture", "false")],
    },
  },
  {
    id: "support-triage",
    name: "AI support triage",
    description: "Classify incoming tickets with an AI agent, open a GitHub issue for urgent bugs, and log the rest in Notion.",
    category: "Support",
    featured: true,
    graph: {
      nodes: [
        n("hook", "trigger.webhook", "Ticket webhook", 0, 160, {}),
        n("agent", "ai.agent", "Classify ticket", 260, 160, {
          system: "You triage support tickets. Reply in one short sentence that starts with URGENT or NORMAL and includes the category.",
          prompt: "Ticket from {{ $json.email }}: {{ $json.subject }}\n\n{{ $json.body }}",
        }),
        n("urgent", "core.if", "Urgent?", 540, 160, { left: "{{ $json.text }}", operator: "contains", right: "URGENT" }),
        n("issue", "github.create_issue", "Open bug issue", 820, 40, {
          title: "[ticket] {{ $json.subject }}",
          body: "{{ $json.body }}\n\nAI triage: {{ $json.text }}",
        }),
        n("notion", "notion.create_page", "Log in Notion", 820, 280, {
          title: "Ticket: {{ $json.subject }}",
          content: "From {{ $json.email }}\n\n{{ $json.body }}\n\nAI triage: {{ $json.text }}",
        }),
      ],
      edges: [e("hook", "agent"), e("agent", "urgent"), e("urgent", "issue", "true"), e("urgent", "notion", "false")],
    },
  },
  {
    id: "standup-digest",
    name: "Weekday standup digest",
    description: "Every weekday at 9:00, format a short digest and post it to your team channel.",
    category: "Ops",
    graph: {
      nodes: [
        n("schedule", "trigger.schedule", "Weekday 9:00", 0, 120, { cron: "0 9 * * 1-5", timezone: "UTC" }),
        n("format", "core.set", "Build digest", 260, 120, {
          json: '{\n  "title": "Daily standup digest",\n  "date": "{{ $now }}",\n  "body": "Share what shipped, what is blocked and what is next."\n}',
        }),
        n("post", "slack.send", "Post digest", 520, 120, { channel: "#team-updates", text: "*{{ $json.title }}* ({{ $json.date }})\\n{{ $json.body }}" }),
      ],
      edges: [e("schedule", "format"), e("format", "post")],
    },
  },
  {
    id: "customer-onboarding",
    name: "Customer onboarding",
    description: "Turn a signed-up form into a Stripe customer, a welcome email and a Slack announcement.",
    category: "Sales",
    graph: {
      nodes: [
        n("form", "trigger.form", "Signup form", 0, 140, {
          title: "Create your workspace",
          description: "We will set up billing and send your welcome email.",
          fields: JSON.stringify(
            [
              { key: "name", label: "Full name", type: "text" },
              { key: "email", label: "Work email", type: "email" },
              { key: "company", label: "Company", type: "text" },
            ],
            null,
            2,
          ),
        }),
        n("stripe", "stripe.create_customer", "Create Stripe customer", 270, 140, { email: "{{ $json.email }}", name: "{{ $json.name }}" }),
        n("email", "resend.send_email", "Welcome email", 540, 140, {
          subject: "Welcome aboard, {{ $json.name }}",
          html: "<p>Hi {{ $json.name }}, your workspace for {{ $json.company }} is ready.</p><p>Billing is set up under {{ $json.id }}.</p>",
        }),
        n("slack", "slack.send", "Announce in Slack", 810, 140, { channel: "#customers", text: "New customer: {{ $json.name }} ({{ $json.company }})" }),
      ],
      edges: [e("form", "stripe"), e("stripe", "email"), e("email", "slack")],
    },
  },
  {
    id: "notion-crm-sync",
    name: "Notion CRM sync",
    description: "Every inbound request becomes a Notion page and a Discord ping for the account team.",
    category: "Ops",
    graph: {
      nodes: [
        n("form", "trigger.form", "Contact form", 0, 120, {
          title: "Contact the team",
          description: "We reply to every message within one business day.",
          fields: JSON.stringify(
            [
              { key: "name", label: "Name", type: "text" },
              { key: "email", label: "Email", type: "email" },
              { key: "request", label: "How can we help?", type: "textarea" },
            ],
            null,
            2,
          ),
        }),
        n("notion", "notion.create_page", "Add to CRM", 270, 120, { titleProperty: "Name", title: "{{ $json.name }}", content: "Email: {{ $json.email }}\n\n{{ $json.request }}" }),
        n("discord", "discord.send", "Ping account team", 540, 120, { content: "New CRM entry from {{ $json.name }}: {{ $json.request }}" }),
      ],
      edges: [e("form", "notion"), e("notion", "discord")],
    },
  },
  {
    id: "ai-chat-assistant",
    name: "AI chat assistant",
    description: "A hosted chat page that answers visitor questions with an AI agent.",
    category: "AI",
    featured: true,
    graph: {
      nodes: [
        n("chat", "trigger.chat", "Chat page", 0, 120, { welcome: "Hi! Ask me about our plans, onboarding or support." }),
        n("agent", "ai.agent", "Answer with AI", 270, 120, {
          system: "You are a friendly, concise assistant for a B2B workflow automation company. Keep answers under 80 words.",
          prompt: "{{ $json.message }}",
        }),
        n("reply", "core.set", "Shape reply", 540, 120, { json: '{\n  "reply": "{{ $json.text }}"\n}' }),
      ],
      edges: [e("chat", "agent"), e("agent", "reply")],
    },
  },
  {
    id: "approval-refund",
    name: "Approval-gated refund",
    description: "Pause refund requests until a manager approves, then confirm the customer by email.",
    category: "Finance",
    graph: {
      nodes: [
        n("form", "trigger.form", "Refund request", 0, 140, {
          title: "Request a refund",
          description: "We review every request within one business day.",
          fields: JSON.stringify(
            [
              { key: "name", label: "Name", type: "text" },
              { key: "email", label: "Email", type: "email" },
              { key: "amount", label: "Amount (USD)", type: "number" },
              { key: "reason", label: "Reason", type: "textarea" },
            ],
            null,
            2,
          ),
        }),
        n("approval", "core.approval", "Manager approval", 270, 140, { message: "Refund ${{ $json.amount }} to {{ $json.name }} ({{ $json.email }})? Reason: {{ $json.reason }}" }),
        n("email", "resend.send_email", "Confirm refund", 540, 140, {
          subject: "Your refund is approved",
          html: "<p>Hi {{ $json.name }},</p><p>Your refund of ${{ $json.amount }} has been approved.</p>",
        }),
      ],
      edges: [e("form", "approval"), e("approval", "email")],
    },
  },
];

export function getTemplate(id: string): WorkflowTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
