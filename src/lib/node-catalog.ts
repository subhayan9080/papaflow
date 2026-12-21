import type { PlanId } from "./types";

export type NodeCategory = "trigger" | "core" | "ai" | "app";

export interface FieldDef {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "select" | "json" | "code" | "credential";
  placeholder?: string;
  help?: string;
  options?: { value: string; label: string }[];
  credentialType?: string;
  defaultValue?: string | number;
}

export interface NodeTypeDef {
  type: string;
  label: string;
  description: string;
  category: NodeCategory;
  icon: string;
  outputs: { id: string; label?: string }[];
  fields: FieldDef[];
  defaults: Record<string, unknown>;
  minPlan?: PlanId;
  app?: string;
}

export const CATEGORY_LABELS: Record<NodeCategory, string> = {
  trigger: "Triggers",
  core: "Flow & data",
  ai: "AI",
  app: "Connectors",
};

const COMMON_TIMEZONES = [
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "New York" },
  { value: "America/Los_Angeles", label: "Los Angeles" },
  { value: "Europe/London", label: "London" },
  { value: "Europe/Berlin", label: "Berlin" },
  { value: "Asia/Kolkata", label: "Kolkata" },
  { value: "Asia/Singapore", label: "Singapore" },
  { value: "Australia/Sydney", label: "Sydney" },
];

export const NODE_TYPES: NodeTypeDef[] = [
  {
    type: "trigger.manual",
    label: "Manual trigger",
    description: "Start the workflow from the Run button or the API.",
    category: "trigger",
    icon: "MousePointerClick",
    outputs: [],
    fields: [
      {
        key: "sample",
        label: "Sample payload",
        type: "json",
        help: "Passed as $json when you run from the editor.",
        defaultValue: '{\n  "message": "hello from papaflow"\n}',
      },
    ],
    defaults: { sample: '{\n  "message": "hello from papaflow"\n}' },
  },
  {
    type: "trigger.webhook",
    label: "Webhook trigger",
    description: "Receive a POST request on a unique URL.",
    category: "trigger",
    icon: "Webhook",
    outputs: [],
    fields: [
      {
        key: "secret",
        label: "Shared secret (optional)",
        type: "text",
        placeholder: "sent as x-webhook-secret header",
        help: "When set, callers must send the same value in the x-webhook-secret header.",
      },
    ],
    defaults: { secret: "" },
  },
  {
    type: "trigger.schedule",
    label: "Schedule trigger",
    description: "Run on a cron schedule while the workflow is published.",
    category: "trigger",
    icon: "Clock",
    minPlan: "pro",
    outputs: [],
    fields: [
      { key: "cron", label: "Cron expression", type: "text", placeholder: "0 9 * * 1-5", help: "Minute hour day-of-month month day-of-week." },
      { key: "timezone", label: "Timezone", type: "select", options: COMMON_TIMEZONES },
    ],
    defaults: { cron: "0 9 * * 1-5", timezone: "UTC" },
  },
  {
    type: "trigger.form",
    label: "Form trigger",
    description: "Collect submissions on a hosted form and start the workflow.",
    category: "trigger",
    icon: "FormInput",
    outputs: [],
    fields: [
      { key: "title", label: "Form title", type: "text", defaultValue: "Request intake" },
      { key: "description", label: "Description", type: "textarea", defaultValue: "Tell us what you need and the team will follow up." },
      {
        key: "fields",
        label: "Form fields",
        type: "json",
        help: 'Array of {"key","label","type"} where type is text, email, textarea or number.',
        defaultValue: '[\n  { "key": "name", "label": "Your name", "type": "text" },\n  { "key": "email", "label": "Work email", "type": "email" },\n  { "key": "request", "label": "What do you need?", "type": "textarea" }\n]',
      },
    ],
    defaults: {
      title: "Request intake",
      description: "Tell us what you need and the team will follow up.",
      fields: '[\n  { "key": "name", "label": "Your name", "type": "text" },\n  { "key": "email", "label": "Work email", "type": "email" },\n  { "key": "request", "label": "What do you need?", "type": "textarea" }\n]',
    },
  },
  {
    type: "trigger.chat",
    label: "Chat trigger",
    description: "Give the workflow a chat page visitors can message.",
    category: "trigger",
    icon: "MessageSquare",
    minPlan: "pro",
    outputs: [],
    fields: [
      { key: "welcome", label: "Welcome message", type: "text", defaultValue: "Hi! Ask me anything and I will look it up." },
    ],
    defaults: { welcome: "Hi! Ask me anything and I will look it up." },
  },
  {
    type: "core.if",
    label: "If",
    description: "Route items down the true or false branch.",
    category: "core",
    icon: "GitBranch",
    outputs: [
      { id: "true", label: "true" },
      { id: "false", label: "false" },
    ],
    fields: [
      { key: "left", label: "Value", type: "text", placeholder: "{{ $json.amount }}", help: "Supports {{ $json.field }} templates." },
      {
        key: "operator",
        label: "Condition",
        type: "select",
        options: [
          { value: "equals", label: "equals" },
          { value: "not_equals", label: "does not equal" },
          { value: "contains", label: "contains" },
          { value: "greater_than", label: "is greater than" },
          { value: "less_than", label: "is less than" },
          { value: "exists", label: "exists" },
          { value: "is_empty", label: "is empty" },
        ],
        defaultValue: "equals",
      },
      { key: "right", label: "Compare with", type: "text", placeholder: "100" },
    ],
    defaults: { left: "{{ $json.message }}", operator: "exists", right: "" },
  },
  {
    type: "core.set",
    label: "Set fields",
    description: "Shape the data passed to the next step.",
    category: "core",
    icon: "Braces",
    outputs: [],
    fields: [
      {
        key: "json",
        label: "Fields (JSON)",
        type: "json",
        help: "Values can use {{ $json.field }} templates. Keys are merged onto the incoming item.",
        defaultValue: '{\n  "receivedAt": "{{ $now }}"\n}',
      },
    ],
    defaults: { json: '{\n  "receivedAt": "{{ $now }}"\n}' },
  },
  {
    type: "core.code",
    label: "Code",
    description: "Transform items with JavaScript. Return the new item.",
    category: "core",
    icon: "Code2",
    outputs: [],
    fields: [
      {
        key: "code",
        label: "JavaScript",
        type: "code",
        help: "Available: $json (current item), $trigger (trigger data), $run (run id). Return an object.",
        defaultValue: "const text = String($json.message ?? '');\nreturn {\n  ...$json,\n  upper: text.toUpperCase(),\n  length: text.length,\n};",
      },
    ],
    defaults: {
      code: "const text = String($json.message ?? '');\nreturn {\n  ...$json,\n  upper: text.toUpperCase(),\n  length: text.length,\n};",
    },
  },
  {
    type: "core.http",
    label: "HTTP request",
    description: "Call any JSON API.",
    category: "core",
    icon: "Globe",
    outputs: [],
    fields: [
      {
        key: "method",
        label: "Method",
        type: "select",
        options: ["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m })),
        defaultValue: "GET",
      },
      { key: "url", label: "URL", type: "text", placeholder: "https://api.example.com/items", help: "Supports templates." },
      { key: "headers", label: "Headers (JSON)", type: "json", defaultValue: "{}" },
      { key: "body", label: "Body", type: "textarea", placeholder: '{"title": "{{ $json.title }}"}', help: "Sent as JSON when it parses, otherwise as text." },
      { key: "timeout", label: "Timeout (seconds)", type: "number", defaultValue: 20 },
    ],
    defaults: { method: "GET", url: "", headers: "{}", body: "", timeout: 20 },
  },
  {
    type: "core.approval",
    label: "Approval",
    description: "Pause the run until a teammate approves or rejects it.",
    category: "core",
    icon: "ShieldCheck",
    minPlan: "pro",
    outputs: [],
    fields: [
      { key: "message", label: "Question to approve", type: "textarea", defaultValue: "Approve: {{ $json.request ?? 'continue this run' }}" },
      { key: "notifySlack", label: "Notify Slack connection (optional)", type: "credential", credentialType: "slack", help: "Posts the approval request to a channel." },
      { key: "channel", label: "Slack channel", type: "text", placeholder: "#ops-approvals" },
    ],
    defaults: { message: "Approve this run to continue.", notifySlack: "", channel: "" },
  },
  {
    type: "ai.agent",
    label: "AI Agent",
    description: "Send a prompt to a language model and use its answer.",
    category: "ai",
    icon: "Bot",
    minPlan: "pro",
    outputs: [],
    fields: [
      { key: "system", label: "System instructions", type: "textarea", defaultValue: "You are a concise operations assistant. Answer in plain text." },
      { key: "prompt", label: "Prompt", type: "textarea", placeholder: "Summarise this request: {{ $json.request }}" },
      {
        key: "model",
        label: "Model",
        type: "select",
        options: [
          { value: "auto", label: "Auto (first configured provider)" },
          { value: "fast", label: "Fast (mini / haiku)" },
          { value: "quality", label: "Quality (flagship)" },
        ],
        defaultValue: "auto",
      },
    ],
    defaults: { system: "You are a concise operations assistant. Answer in plain text.", prompt: "Summarise this request: {{ $json.request }}", model: "auto" },
  },
  {
    type: "slack.send",
    label: "Slack: send message",
    description: "Post a message to a Slack channel.",
    category: "app",
    icon: "MessageSquare",
    app: "Slack",
    outputs: [],
    fields: [
      { key: "credential", label: "Slack connection", type: "credential", credentialType: "slack" },
      { key: "channel", label: "Channel", type: "text", placeholder: "#ops" },
      { key: "text", label: "Message", type: "textarea", placeholder: "New request from {{ $json.name }}" },
    ],
    defaults: { credential: "", channel: "#general", text: "{{ $json.message }}" },
  },
  {
    type: "discord.send",
    label: "Discord: send message",
    description: "Post to a Discord channel webhook.",
    category: "app",
    icon: "Hash",
    app: "Discord",
    outputs: [],
    fields: [
      { key: "credential", label: "Discord connection", type: "credential", credentialType: "discord" },
      { key: "content", label: "Message", type: "textarea", placeholder: "{{ $json.message }}" },
    ],
    defaults: { credential: "", content: "{{ $json.message }}" },
  },
  {
    type: "telegram.send",
    label: "Telegram: send message",
    description: "Message a Telegram chat through your bot.",
    category: "app",
    icon: "Send",
    app: "Telegram",
    outputs: [],
    fields: [
      { key: "credential", label: "Telegram connection", type: "credential", credentialType: "telegram" },
      { key: "chatId", label: "Chat ID", type: "text", placeholder: "123456789" },
      { key: "text", label: "Message", type: "textarea", placeholder: "{{ $json.message }}" },
    ],
    defaults: { credential: "", chatId: "", text: "{{ $json.message }}" },
  },
  {
    type: "notion.create_page",
    label: "Notion: create page",
    description: "Add a page to a Notion database.",
    category: "app",
    icon: "FileText",
    app: "Notion",
    outputs: [],
    fields: [
      { key: "credential", label: "Notion connection", type: "credential", credentialType: "notion" },
      { key: "databaseId", label: "Database ID", type: "text" },
      { key: "titleProperty", label: "Title property name", type: "text", defaultValue: "Name", help: "The title column in your Notion database." },
      { key: "title", label: "Title", type: "text", placeholder: "{{ $json.name }}" },
      { key: "content", label: "Page content", type: "textarea", placeholder: "{{ $json.request }}" },
    ],
    defaults: { credential: "", databaseId: "", title: "{{ $json.title ?? $json.name ?? 'New page' }}", content: "" },
  },
  {
    type: "stripe.create_customer",
    label: "Stripe: create customer",
    description: "Create a customer in Stripe.",
    category: "app",
    icon: "CreditCard",
    app: "Stripe",
    outputs: [],
    fields: [
      { key: "credential", label: "Stripe connection", type: "credential", credentialType: "stripe" },
      { key: "email", label: "Email", type: "text", placeholder: "{{ $json.email }}" },
      { key: "name", label: "Name", type: "text", placeholder: "{{ $json.name }}" },
    ],
    defaults: { credential: "", email: "{{ $json.email }}", name: "{{ $json.name }}" },
  },
  {
    type: "github.create_issue",
    label: "GitHub: create issue",
    description: "Open an issue in a GitHub repository.",
    category: "app",
    icon: "CircleDot",
    app: "GitHub",
    outputs: [],
    fields: [
      { key: "credential", label: "GitHub connection", type: "credential", credentialType: "github" },
      { key: "repo", label: "Repository", type: "text", placeholder: "owner/repo" },
      { key: "title", label: "Title", type: "text", placeholder: "{{ $json.title ?? $json.subject }}" },
      { key: "body", label: "Body", type: "textarea", placeholder: "{{ $json.request }}" },
    ],
    defaults: { credential: "", repo: "", title: "{{ $json.title ?? $json.subject ?? 'New issue' }}", body: "{{ $json.body ?? $json.request ?? '' }}" },
  },
  {
    type: "resend.send_email",
    label: "Resend: send email",
    description: "Send a transactional email through Resend.",
    category: "app",
    icon: "Mail",
    app: "Resend",
    outputs: [],
    fields: [
      { key: "credential", label: "Resend connection", type: "credential", credentialType: "resend" },
      { key: "from", label: "From", type: "text", placeholder: "PapaFlow <ops@yourdomain.com>" },
      { key: "to", label: "To", type: "text", placeholder: "{{ $json.email }}" },
      { key: "subject", label: "Subject", type: "text", placeholder: "We received your request" },
      { key: "html", label: "HTML body", type: "textarea", placeholder: "<p>Thanks {{ $json.name }}, we are on it.</p>" },
    ],
    defaults: { credential: "", from: "", to: "{{ $json.email }}", subject: "Update from our team", html: "<p>{{ $json.message }}</p>" },
  },
  {
    type: "airtable.create_record",
    label: "Airtable: create record",
    description: "Add a row to an Airtable table.",
    category: "app",
    icon: "Table",
    app: "Airtable",
    outputs: [],
    fields: [
      { key: "credential", label: "Airtable connection", type: "credential", credentialType: "airtable" },
      { key: "baseId", label: "Base ID", type: "text", placeholder: "appXXXXXXXXXXXXXX" },
      { key: "table", label: "Table name", type: "text", placeholder: "Leads" },
      { key: "fields", label: "Fields (JSON)", type: "json", placeholder: '{"Name": "{{ $json.name }}"}' },
    ],
    defaults: { credential: "", baseId: "", table: "", fields: '{\n  "Name": "{{ $json.name }}"\n}' },
  },
];

export const NODE_TYPE_MAP: Record<string, NodeTypeDef> = Object.fromEntries(
  NODE_TYPES.map((n) => [n.type, n]),
);

export function getNodeDef(type: string): NodeTypeDef | undefined {
  return NODE_TYPE_MAP[type];
}

export function defaultConfig(type: string): Record<string, unknown> {
  return { ...(NODE_TYPE_MAP[type]?.defaults ?? {}) };
}

export function isTriggerNode(type: string): boolean {
  return type.startsWith("trigger.");
}

export function triggerKindOf(type: string): string | null {
  return isTriggerNode(type) ? type.split(".")[1] : null;
}

export interface CredentialTypeDef {
  type: string;
  label: string;
  docsUrl: string;
  fields: { key: string; label: string; placeholder?: string; help?: string; secret?: boolean }[];
}

export const CREDENTIAL_TYPES: CredentialTypeDef[] = [
  {
    type: "slack",
    label: "Slack",
    docsUrl: "https://api.slack.com/authentication/token-types",
    fields: [
      { key: "token", label: "Bot token", placeholder: "xoxb-…", help: "Needs the chat:write scope.", secret: true },
    ],
  },
  {
    type: "discord",
    label: "Discord",
    docsUrl: "https://support.discord.com/hc/en-us/articles/228383668",
    fields: [
      { key: "webhookUrl", label: "Channel webhook URL", placeholder: "https://discord.com/api/webhooks/…" },
    ],
  },
  {
    type: "telegram",
    label: "Telegram",
    docsUrl: "https://core.telegram.org/bots/tutorial",
    fields: [
      { key: "botToken", label: "Bot token", placeholder: "123456:ABC…", help: "From @BotFather.", secret: true },
    ],
  },
  {
    type: "notion",
    label: "Notion",
    docsUrl: "https://developers.notion.com/docs/create-a-notion-integration",
    fields: [
      { key: "apiToken", label: "Internal integration token", placeholder: "ntn_…", secret: true },
    ],
  },
  {
    type: "stripe",
    label: "Stripe",
    docsUrl: "https://docs.stripe.com/keys",
    fields: [
      { key: "secretKey", label: "Secret key", placeholder: "sk_live_… or sk_test_…", secret: true },
    ],
  },
  {
    type: "github",
    label: "GitHub",
    docsUrl: "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens",
    fields: [
      { key: "token", label: "Personal access token", placeholder: "ghp_…", help: "Needs repo (or issues: write) scope.", secret: true },
    ],
  },
  {
    type: "resend",
    label: "Resend",
    docsUrl: "https://resend.com/docs/dashboard/api-keys/introduction",
    fields: [
      { key: "apiKey", label: "API key", placeholder: "re_…", secret: true },
    ],
  },
  {
    type: "airtable",
    label: "Airtable",
    docsUrl: "https://airtable.com/developers/web/guides/personal-access-tokens",
    fields: [
      { key: "apiToken", label: "Personal access token", placeholder: "pat…", secret: true },
    ],
  },
];

export function credentialTypeDef(type: string): CredentialTypeDef | undefined {
  return CREDENTIAL_TYPES.find((c) => c.type === type);
}

export function summarizeNode(node: { type: string; config: Record<string, unknown> }): string {
  const c = node.config ?? {};
  switch (node.type) {
    case "trigger.manual":
      return "Run from the editor";
    case "trigger.webhook":
      return c.secret ? "POST · secret required" : "POST · open URL";
    case "trigger.schedule":
      return `${c.cron ?? ""} ${c.timezone ?? "UTC"}`.trim();
    case "trigger.form":
      return String(c.title ?? "Form");
    case "trigger.chat":
      return "Chat page";
    case "core.if":
      return `${String(c.left ?? "").slice(0, 22) || "value"} ${String(c.operator ?? "equals").replace("_", " ")} ${String(c.right ?? "").slice(0, 14)}`.trim();
    case "core.set":
      return "Map fields";
    case "core.code":
      return "JavaScript";
    case "core.http":
      return `${c.method ?? "GET"} ${String(c.url ?? "").replace(/^https?:\/\//, "").slice(0, 28) || "URL"}`;
    case "core.approval":
      return "Pause for approval";
    case "ai.agent":
      return String(c.prompt ?? "Prompt").slice(0, 36);
    case "slack.send":
      return `${c.channel ?? "#general"}`;
    case "discord.send":
      return "Webhook message";
    case "telegram.send":
      return c.chatId ? `Chat ${c.chatId}` : "Chat message";
    case "notion.create_page":
      return String(c.title ?? "New page").slice(0, 32);
    case "stripe.create_customer":
      return "Create customer";
    case "github.create_issue":
      return String(c.repo ?? "owner/repo");
    case "resend.send_email":
      return String(c.subject ?? "Email").slice(0, 32);
    case "airtable.create_record":
      return `${c.table ?? "Table"}`;
    default:
      return node.type;
  }
}
