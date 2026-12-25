export interface HelpArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  keywords: string[];
  body: string[];
  steps?: string[];
  cta?: { label: string; href: string };
}

export const HELP_CATEGORIES = [
  "Getting started",
  "Workflows",
  "Triggers & runs",
  "Approvals & AI",
  "Connections",
  "Plans & billing",
] as const;

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: "first-workflow",
    category: "Getting started",
    title: "Build your first workflow",
    summary: "Go from an empty workspace to a published automation in five steps.",
    keywords: ["new", "start", "create", "automation", "onboarding", "editor"],
    body: [
      "A workflow is a chain of steps that starts with a trigger and continues with actions. You can build one from scratch or start with a ready-made template.",
    ],
    steps: [
      "Open Workflows and choose New workflow.",
      "Pick a trigger such as Manual, Webhook, Schedule, Form or Chat.",
      "Drag actions onto the canvas and connect them in order.",
      "Configure each step on the right panel and use Test run to check the output.",
      "Publish the workflow to activate its trigger and share links.",
    ],
    cta: { label: "Create a workflow", href: "/workflows?new=1" },
  },
  {
    id: "use-a-template",
    category: "Getting started",
    title: "Start from a template",
    summary: "Use a pre-built workflow, then adapt the steps to your own tools.",
    keywords: ["template", "gallery", "example", "blueprint", "sample"],
    body: [
      "Templates come with triggers, actions and sample configuration already wired together. Creating a workflow from a template copies it into your workspace so you can edit freely.",
    ],
    steps: [
      "Open Templates and search or filter by category.",
      "Preview the steps included in the template.",
      "Choose Use template to add it to your workspace.",
      "Open the new workflow, adjust the connections and fields, then publish.",
    ],
    cta: { label: "Browse templates", href: "/templates" },
  },
  {
    id: "connect-steps",
    category: "Workflows",
    title: "Connect steps and branch with If",
    summary: "Pass data between steps and route runs down two different paths.",
    keywords: ["if", "branch", "condition", "variables", "templates", "data", "map", "expression"],
    body: [
      "Each step receives the previous step's output as JSON. Reference fields with template syntax such as {{ $json.email }} in any text field, URL, header or body.",
      "The If step evaluates a condition and sends the run down its true or false output. Only the matching branch runs.",
    ],
    steps: [
      "Drag an If step onto the canvas after the step that produces the value.",
      "Set Value, Condition and Compare with, or use exists / is empty for single-value checks.",
      "Connect the true and false outputs to different next steps.",
    ],
  },
  {
    id: "test-and-publish",
    category: "Workflows",
    title: "Test, publish and unpublish",
    summary: "Understand the difference between draft workflows and live triggers.",
    keywords: ["publish", "draft", "test run", "save", "live", "deactivate"],
    body: [
      "While a workflow is a draft, its webhook, form and chat links are not reachable and schedule triggers do not fire. A manual test run still works so you can check every step.",
      "Publishing activates the trigger and makes the workflow count towards your active workflow limit. Unpublishing returns it to draft and stops external triggers.",
    ],
    steps: [
      "Use Test run in the editor to execute the workflow once and inspect the run log.",
      "Fix any failing step before going live.",
      "Choose Publish, then copy the webhook, form or chat link from the trigger step when you need it.",
    ],
  },
  {
    id: "choose-a-trigger",
    category: "Triggers & runs",
    title: "Choose the right trigger",
    summary: "Compare manual, webhook, schedule, form and chat triggers.",
    keywords: ["trigger", "webhook", "schedule", "cron", "form", "chat", "start", "timezone"],
    body: [
      "Manual runs start from the editor or dashboard and are best for testing.",
      "Webhook triggers accept a POST request and pass the JSON body, form fields or text as the first step's data.",
      "Schedule triggers use a cron expression and a timezone. For example 0 9 * * 1-5 runs at 09:00 on weekdays. Schedules require a plan with schedules enabled.",
      "Form triggers publish a hosted form that creates a run for every submission. Chat triggers publish a hosted chat page.",
    ],
    cta: { label: "Connect an app", href: "/connections" },
  },
  {
    id: "webhook-secret",
    category: "Triggers & runs",
    title: "Secure a webhook trigger",
    summary: "Require a shared secret header on every incoming webhook call.",
    keywords: ["webhook", "secret", "security", "header", "x-webhook-secret", "post", "curl", "api"],
    body: [
      "Add a Shared secret in the webhook trigger config, then send it with each request in the x-webhook-secret header. Calls without a matching secret are rejected with 401.",
      "Requests must be POST and the workflow must be published. A successful call returns 202 with a run id.",
    ],
    steps: [
      "Open the webhook trigger step and copy its URL.",
      "Set a Shared secret in the step config and publish the workflow.",
      "Send a POST request with the header x-webhook-secret: <your secret> and a JSON body.",
    ],
  },
  {
    id: "read-run-logs",
    category: "Triggers & runs",
    title: "Read a run log and handle failures",
    summary: "See what every step received, returned and why a run stopped.",
    keywords: ["run", "log", "error", "retry", "failed", "history", "debug", "output", "status"],
    body: [
      "Every execution creates a run with a step-by-step log: inputs, outputs, duration and any error message. Open Runs to filter by status and inspect a run.",
      "A failing step retries automatically before the run is marked as failed, and downstream steps do not execute. Fix the step configuration, then run again or retry from the workflow.",
    ],
    cta: { label: "View runs", href: "/runs" },
  },
  {
    id: "approvals",
    category: "Approvals & AI",
    title: "Pause a run for human approval",
    summary: "Checkpoint a workflow and let a teammate approve or reject it.",
    keywords: ["approval", "human", "review", "pause", "waiting", "checkpoint", "resume", "reject"],
    body: [
      "Add an Approval step where a person should confirm before the workflow continues. The run pauses in a waiting state and appears in the approval queue.",
      "When a teammate approves, the run resumes from the approval step without re-running the earlier steps. Rejecting stops the run. Approvals require a plan with approvals enabled.",
    ],
    cta: { label: "Review approvals", href: "/runs?status=waiting" },
  },
  {
    id: "ai-steps",
    category: "Approvals & AI",
    title: "Use AI Agent and the AI builder",
    summary: "Generate workflow drafts with AI and add AI reasoning steps.",
    keywords: ["ai", "agent", "builder", "prompt", "llm", "openai", "generate", "chat"],
    body: [
      "The AI builder turns a plain-language description into a draft workflow graph that you can edit before publishing. The AI Agent step calls a model during a run and passes its reply to later steps.",
      "Both AI features require a plan with the AI builder enabled and a configured model connection.",
    ],
  },
  {
    id: "credentials",
    category: "Connections",
    title: "Store credentials securely",
    summary: "Connect Slack, Notion, Stripe and other apps without exposing keys.",
    keywords: ["connection", "credential", "api key", "token", "secret", "slack", "stripe", "github", "notion", "airtable"],
    body: [
      "Connections holds the credentials your steps use, such as Slack bot tokens, Stripe API keys or SMTP details for email. Secrets are encrypted before they are stored and are never shown again after saving.",
      "Credentials belong to the current workspace. Adding, rotating or removing a connection takes effect for the next run.",
    ],
    cta: { label: "Manage connections", href: "/connections" },
  },
  {
    id: "plans-and-limits",
    category: "Plans & billing",
    title: "Plans, runs and limits",
    summary: "What each plan includes and how monthly run usage is counted.",
    keywords: ["plan", "price", "billing", "quota", "limit", "usage", "starter", "pro", "scale", "upgrade"],
    body: [
      "Starter is free with 5 active workflows, 500 runs per month and 3 connections. Pro adds 50 workflows, 25,000 runs, 25 connections, plus schedules, approvals and the AI builder. Scale includes 500 workflows, 250,000 runs, 200 connections and priority execution.",
      "A run is counted each time a workflow executes, whether it succeeds or fails. Your usage and percentage of the monthly limit are shown in the sidebar and on the dashboard.",
    ],
    cta: { label: "View plan settings", href: "/settings" },
  },
  {
    id: "workspaces",
    category: "Plans & billing",
    title: "Switch workspaces and sign out",
    summary: "Move between team workspaces and manage your session.",
    keywords: ["workspace", "team", "org", "switch", "account", "sign out", "login", "session"],
    body: [
      "Use the workspace selector at the top of the sidebar to switch between the teams you belong to. Workflows, runs, connections and usage are separate for each workspace.",
      "Sign out from the account row at the bottom of the sidebar. On shared devices, sign out when you finish to end the session.",
    ],
  },
];
