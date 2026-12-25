import vm from "node:vm";
import { chatComplete } from "./ai";
import type { NodeExecContext, NodeExecResult, NodeExecutor } from "./engine";
import { safeFetch } from "./ssrf";
import { parseJsonTemplate, renderString, renderValue, toNumber, type TemplateScope } from "./template";

function scopeOf(ctx: NodeExecContext): TemplateScope {
  return {
    $json: ctx.input.json,
    $trigger: ctx.trigger.data,
    $now: new Date().toISOString(),
    $run: ctx.run.id,
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function needSecret(ctx: NodeExecContext, credentialId: unknown, label: string): string {
  const id = typeof credentialId === "string" ? credentialId.trim() : "";
  if (!id) throw new Error(`Pick a ${label} connection in this step, or add one on the Connections page.`);
  const secret = ctx.getSecret(id);
  if (!secret) throw new Error(`The selected ${label} connection could not be found or decrypted.`);
  try {
    const parsed = JSON.parse(secret) as Record<string, string>;
    const first = Object.values(parsed).find((v) => typeof v === "string" && v.trim());
    if (!first) throw new Error("empty");
    return secret;
  } catch {
    throw new Error(`The selected ${label} connection is empty. Re-enter its credentials.`);
  }
}

function secretField(raw: string, key: string, label: string): string {
  const parsed = JSON.parse(raw) as Record<string, string>;
  const value = parsed[key];
  if (!value) throw new Error(`The ${label} connection is missing "${key}".`);
  return value;
}

async function fetchJson(res: Response, label: string): Promise<any> {
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = data?.error?.message ?? data?.message ?? data?.error ?? text.slice(0, 200) ?? res.statusText;
    throw new Error(`${label} failed (${res.status}): ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }
  return data;
}

const triggerNode: NodeExecutor = async (ctx) => {
  if (ctx.node.type === "trigger.manual" && (!ctx.trigger.data || Object.keys(ctx.trigger.data).length === 0)) {
    try {
      const sample = ctx.node.config.sample ? JSON.parse(String(ctx.node.config.sample)) : {};
      return { output: sample };
    } catch {
      return { output: {} };
    }
  }
  return { output: ctx.input.json ?? {} };
};

const ifNode: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const c = ctx.node.config;
  const left = renderValue(c.left ?? "", scope);
  const right = renderValue(c.right ?? "", scope);
  const op = String(c.operator ?? "equals");
  let cond = false;
  const bothNumeric = !Number.isNaN(toNumber(left)) && !Number.isNaN(toNumber(right)) && left !== "" && right !== "";
  switch (op) {
    case "equals":
      cond = bothNumeric ? toNumber(left) === toNumber(right) : String(left ?? "") === String(right ?? "");
      break;
    case "not_equals":
      cond = bothNumeric ? toNumber(left) !== toNumber(right) : String(left ?? "") !== String(right ?? "");
      break;
    case "contains":
      cond = String(Array.isArray(left) ? left.join(",") : (left ?? "")).toLowerCase().includes(String(right ?? "").toLowerCase());
      break;
    case "greater_than":
      cond = !Number.isNaN(toNumber(left)) && !Number.isNaN(toNumber(right)) && toNumber(left) > toNumber(right);
      break;
    case "less_than":
      cond = !Number.isNaN(toNumber(left)) && !Number.isNaN(toNumber(right)) && toNumber(left) < toNumber(right);
      break;
    case "exists":
      cond = left !== undefined && left !== null && left !== "";
      break;
    case "is_empty":
      cond = left === undefined || left === null || left === "";
      break;
    default:
      throw new Error(`Unsupported condition operator: ${op}`);
  }
  return { output: ctx.input.json ?? {}, branch: cond ? "true" : "false" };
};

const setNode: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const parsed = parseJsonTemplate(ctx.node.config.json, scope);
  if (isPlainObject(ctx.input.json) && isPlainObject(parsed)) {
    return { output: { ...ctx.input.json, ...parsed } };
  }
  return { output: parsed };
};

const codeNode: NodeExecutor = async (ctx) => {
  const code = String(ctx.node.config.code ?? "");
  if (!code.trim()) throw new Error("Code step is empty.");
  const $json = JSON.parse(JSON.stringify(ctx.input.json ?? {}));
  const $trigger = JSON.parse(JSON.stringify(ctx.trigger.data ?? {}));
  const $run = ctx.run.id;
  const sandbox = {
    $json,
    $trigger,
    $run,
    Math,
    JSON,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    parseInt,
    parseFloat,
    isNaN,
    console: { log: () => undefined, error: () => undefined, warn: () => undefined },
  };
  let result: unknown;
  try {
    const script = new vm.Script(`(function($json, $trigger, $run) {\n"use strict";\n${code}\n})($json, $trigger, $run)`);
    result = script.runInNewContext(sandbox, { timeout: 2000 });
  } catch (err) {
    throw new Error(`Code step failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (result === undefined) throw new Error("Code step returned nothing. Return an object or value.");
  if (result instanceof Promise) throw new Error("Code step must be synchronous.");
  try {
    return { output: JSON.parse(JSON.stringify(result)) };
  } catch {
    throw new Error("Code step returned a value that cannot be serialised as JSON.");
  }
};

const httpNode: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const c = ctx.node.config;
  const url = renderString(c.url ?? "", scope).trim();
  if (!/^https?:\/\//i.test(url)) throw new Error("HTTP step needs a full http:// or https:// URL.");
  const method = String(c.method ?? "GET").toUpperCase();
  const headers = parseJsonTemplate(c.headers ?? "{}", scope);
  const headerMap: Record<string, string> = {};
  if (isPlainObject(headers)) {
    for (const [k, v] of Object.entries(headers)) headerMap[k] = String(v);
  }
  let body: string | undefined;
  const rawBody = c.body === undefined || c.body === null ? "" : renderString(c.body, scope);
  if (rawBody.trim() !== "" && method !== "GET" && method !== "HEAD") {
    try {
      JSON.parse(rawBody);
      if (!Object.keys(headerMap).some((k) => k.toLowerCase() === "content-type")) {
        headerMap["content-type"] = "application/json";
      }
    } catch {
      // send as plain text
    }
    body = rawBody;
  }
  const timeoutSec = Math.max(1, Math.min(60, Number(c.timeout) || 20));
  let res: Response;
  try {
    res = await safeFetch(
      url,
      { method, headers: headerMap, body, signal: AbortSignal.timeout(timeoutSec * 1000) },
      { fetchImpl: ctx.fetchImpl },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Request to ${url} failed: ${msg}`);
  }
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    throw new Error(`Request failed (${res.status}): ${text.slice(0, 240)}`);
  }
  if (isPlainObject(parsed)) return { output: { ...parsed, _http: { status: res.status } } };
  if (Array.isArray(parsed)) return { output: parsed };
  return { output: { body: parsed ?? text, _http: { status: res.status } } };
};

const approvalNode: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const message = renderString(ctx.node.config.message ?? "Approve this run to continue.", scope);
  const slackCred = ctx.node.config.notifySlack;
  if (typeof slackCred === "string" && slackCred && ctx.node.config.channel) {
    try {
      const secret = needSecret(ctx, slackCred, "Slack");
      const token = secretField(secret, "token", "Slack");
      await ctx.fetchImpl("https://slack.com/api/chat.postMessage", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ channel: renderString(ctx.node.config.channel, scope), text: `Approval needed: ${message}` }),
      });
    } catch {
      // Notification is best-effort; the run still pauses for in-app approval.
    }
  }
  return { output: { pending: true, message }, pause: true };
};

const aiAgentNode: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const c = ctx.node.config;
  const prompt = renderString(c.prompt ?? "", scope).trim();
  if (!prompt) throw new Error("AI Agent step needs a prompt.");
  const system = renderString(c.system ?? "", scope).trim();
  const pref = c.model === "fast" || c.model === "quality" ? c.model : "auto";
  const { text, provider } = await chatComplete(
    [...(system ? [{ role: "system" as const, content: system }] : []), { role: "user" as const, content: prompt }],
    { preference: pref, fetchImpl: ctx.fetchImpl, env: ctx.env },
  );
  return { output: { text, provider } };
};

const slackSend: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const token = secretField(needSecret(ctx, ctx.node.config.credential, "Slack"), "token", "Slack");
  const channel = renderString(ctx.node.config.channel ?? "", scope).trim();
  const text = renderString(ctx.node.config.text ?? "", scope);
  if (!channel) throw new Error("Pick a Slack channel.");
  const res = await ctx.fetchImpl("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ channel, text }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "Slack");
  if (data?.ok === false) throw new Error(`Slack rejected the message: ${data.error ?? "unknown error"}`);
  return { output: { ok: true, channel, ts: data?.ts ?? null } };
};

const DISCORD_WEBHOOK_HOSTS = new Set(["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"]);
const DISCORD_WEBHOOK_PATH = /^\/api\/(?:v\d+\/)?webhooks\/\d+\/[A-Za-z0-9_-]+\/?$/;

export function assertDiscordWebhookUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Discord connection has an invalid webhook URL.");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port !== "" ||
    !DISCORD_WEBHOOK_HOSTS.has(host) ||
    !DISCORD_WEBHOOK_PATH.test(url.pathname)
  ) {
    throw new Error("Discord connection must be a Discord webhook URL (https://discord.com/api/webhooks/...).");
  }
  return url;
}

const discordSend: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const rawUrl = secretField(needSecret(ctx, ctx.node.config.credential, "Discord"), "webhookUrl", "Discord");
  const url = assertDiscordWebhookUrl(rawUrl);
  const content = renderString(ctx.node.config.content ?? "", scope);
  const res = await safeFetch(
    url.toString(),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content }),
      signal: AbortSignal.timeout(20000),
    },
    { fetchImpl: ctx.fetchImpl },
  );
  if (!res.ok) throw new Error(`Discord webhook failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return { output: { ok: true } };
};

const telegramSend: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const token = secretField(needSecret(ctx, ctx.node.config.credential, "Telegram"), "botToken", "Telegram");
  const chatId = renderString(ctx.node.config.chatId ?? "", scope).trim();
  const text = renderString(ctx.node.config.text ?? "", scope);
  if (!chatId) throw new Error("Telegram step needs a chat ID.");
  const res = await ctx.fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "Telegram");
  return { output: { ok: true, messageId: data?.result?.message_id ?? null } };
};

const notionCreatePage: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const token = secretField(needSecret(ctx, ctx.node.config.credential, "Notion"), "apiToken", "Notion");
  const databaseId = renderString(ctx.node.config.databaseId ?? "", scope).trim();
  const title = renderString(ctx.node.config.title ?? "New page", scope) || "New page";
  const content = renderString(ctx.node.config.content ?? "", scope);
  const titleProperty = String(ctx.node.config.titleProperty ?? "Name").trim() || "Name";
  if (!databaseId) throw new Error("Notion step needs a database ID.");
  const children = content
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((line) => ({ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: line.slice(0, 1900) } }] } }));
  const res = await ctx.fetchImpl("https://api.notion.com/v1/pages", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, "notion-version": "2022-06-28" },
    body: JSON.stringify({
      parent: { database_id: databaseId },
      properties: { [titleProperty]: { title: [{ type: "text", text: { content: title.slice(0, 1900) } }] } },
      children,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "Notion");
  return { output: { id: data?.id ?? null, url: data?.url ?? null, title } };
};

const stripeCreateCustomer: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const key = secretField(needSecret(ctx, ctx.node.config.credential, "Stripe"), "secretKey", "Stripe");
  const email = renderString(ctx.node.config.email ?? "", scope).trim();
  const name = renderString(ctx.node.config.name ?? "", scope).trim();
  if (!email) throw new Error("Stripe step needs a customer email.");
  const form = new URLSearchParams();
  form.set("email", email);
  if (name) form.set("name", name);
  const res = await ctx.fetchImpl("https://api.stripe.com/v1/customers", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "Stripe");
  return { output: { id: data?.id ?? null, email: data?.email ?? email, name: data?.name ?? name } };
};

const githubCreateIssue: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const token = secretField(needSecret(ctx, ctx.node.config.credential, "GitHub"), "token", "GitHub");
  const repo = renderString(ctx.node.config.repo ?? "", scope).trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("GitHub step needs a repository in owner/repo form.");
  const title = renderString(ctx.node.config.title ?? "", scope).trim();
  const body = renderString(ctx.node.config.body ?? "", scope);
  if (!title) throw new Error("GitHub issue needs a title.");
  const res = await ctx.fetchImpl(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
    },
    body: JSON.stringify({ title, body }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "GitHub");
  return { output: { number: data?.number ?? null, url: data?.html_url ?? null, title } };
};

const resendSendEmail: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const apiKey = secretField(needSecret(ctx, ctx.node.config.credential, "Resend"), "apiKey", "Resend");
  const from = renderString(ctx.node.config.from ?? "", scope).trim();
  const to = renderString(ctx.node.config.to ?? "", scope).split(",").map((s) => s.trim()).filter(Boolean);
  const subject = renderString(ctx.node.config.subject ?? "", scope).trim();
  const html = renderString(ctx.node.config.html ?? "", scope);
  if (!from) throw new Error("Resend step needs a From address.");
  if (!to.length) throw new Error("Resend step needs at least one recipient.");
  if (!subject) throw new Error("Resend step needs a subject.");
  const res = await ctx.fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to, subject, html }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "Resend");
  return { output: { id: data?.id ?? null, to, subject } };
};

const airtableCreateRecord: NodeExecutor = async (ctx) => {
  const scope = scopeOf(ctx);
  const token = secretField(needSecret(ctx, ctx.node.config.credential, "Airtable"), "apiToken", "Airtable");
  const baseId = renderString(ctx.node.config.baseId ?? "", scope).trim();
  const table = renderString(ctx.node.config.table ?? "", scope).trim();
  if (!baseId || !table) throw new Error("Airtable step needs a base ID and table name.");
  const fields = parseJsonTemplate(ctx.node.config.fields ?? "{}", scope);
  if (!isPlainObject(fields)) throw new Error("Airtable fields must be a JSON object.");
  const res = await ctx.fetchImpl(`https://api.airtable.com/v0/${encodeURIComponent(baseId)}/${encodeURIComponent(table)}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ fields, typecast: true }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await fetchJson(res, "Airtable");
  return { output: { id: data?.id ?? null, fields: data?.fields ?? fields } };
};

export const EXECUTORS: Record<string, NodeExecutor> = {
  "trigger.manual": triggerNode,
  "trigger.webhook": triggerNode,
  "trigger.schedule": triggerNode,
  "trigger.form": triggerNode,
  "trigger.chat": triggerNode,
  "core.if": ifNode,
  "core.set": setNode,
  "core.code": codeNode,
  "core.http": httpNode,
  "core.approval": approvalNode,
  "ai.agent": aiAgentNode,
  "slack.send": slackSend,
  "discord.send": discordSend,
  "telegram.send": telegramSend,
  "notion.create_page": notionCreatePage,
  "stripe.create_customer": stripeCreateCustomer,
  "github.create_issue": githubCreateIssue,
  "resend.send_email": resendSendEmail,
  "airtable.create_record": airtableCreateRecord,
};

export type { NodeExecResult };
