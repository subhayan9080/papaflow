export interface TemplateScope {
  $json: unknown;
  $trigger?: unknown;
  $now?: string;
  $run?: string;
  [key: string]: unknown;
}

const EXPR_RE = /\{\{\s*([\s\S]+?)\s*\}\}/g;

function readPath(root: unknown, expr: string): unknown {
  const tokens = expr.match(/[^.\[\]]+|\[['"][^'"]+['"]\]/g);
  if (!tokens) return undefined;
  let cur: unknown = root;
  for (const raw of tokens) {
    if (cur === null || cur === undefined) return undefined;
    const key = raw.startsWith("[") ? raw.slice(2, -1) : raw;
    if (Array.isArray(cur) && /^\d+$/.test(key)) {
      cur = cur[Number(key)];
    } else if (typeof cur === "object") {
      cur = (cur as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return cur;
}

function evaluate(expr: string, scope: TemplateScope): unknown {
  let body = expr.trim();
  let fallback: unknown;
  let hasFallback = false;
  const nil = body.indexOf("??");
  if (nil > 0) {
    hasFallback = true;
    const fb = body.slice(nil + 2).trim();
    body = body.slice(0, nil).trim();
    if ((fb.startsWith('"') && fb.endsWith('"')) || (fb.startsWith("'") && fb.endsWith("'"))) {
      fallback = fb.slice(1, -1);
    } else if (fb === "true" || fb === "false") {
      fallback = fb === "true";
    } else if (fb !== "" && !Number.isNaN(Number(fb))) {
      fallback = Number(fb);
    } else {
      fallback = fb;
    }
  }
  const value = readPath(scope, body);
  if (value === undefined || value === null) return hasFallback ? fallback : value;
  return value;
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function hasTemplate(value: unknown): boolean {
  return typeof value === "string" && /\{\{[\s\S]+?\}\}/.test(value);
}

export function renderValue(value: unknown, scope: TemplateScope): unknown {
  if (typeof value === "string") {
    const whole = value.match(/^\s*\{\{\s*([\s\S]+?)\s*\}\}\s*$/);
    if (whole) {
      const evaluated = evaluate(whole[1], scope);
      return evaluated === undefined ? "" : evaluated;
    }
    return value.replace(EXPR_RE, (_m, expr: string) => stringify(evaluate(expr, scope)));
  }
  if (Array.isArray(value)) return value.map((v) => renderValue(v, scope));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = renderValue(v, scope);
    }
    return out;
  }
  return value;
}

export function renderString(value: unknown, scope: TemplateScope): string {
  return stringify(renderValue(value, scope));
}

export function parseJsonTemplate(raw: unknown, scope: TemplateScope): unknown {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "string") return renderValue(raw, scope);
  if (raw.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON: ${(err as Error).message}`);
  }
  return renderValue(parsed, scope);
}

export function toBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return ["true", "1", "yes", "on"].includes(value.trim().toLowerCase());
  return Boolean(value);
}

export function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
}
