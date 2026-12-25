import { NextResponse, type NextRequest } from "next/server";

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimitBucket {
  name: string;
  identifier?: string;
  limit: number;
  windowMs: number;
}

interface BucketState {
  hits: number[];
  windowMs: number;
}

const buckets = new Map<string, BucketState>();
let lastSweep = 0;

function sweep(now: number) {
  if (now - lastSweep < 60_000 && buckets.size < 5_000) return;
  lastSweep = now;
  for (const [key, state] of buckets) {
    state.hits = state.hits.filter((time) => time > now - state.windowMs);
    if (state.hits.length === 0) buckets.delete(key);
  }
}

function bucketFor(key: string, rule: RateLimitRule, now: number): BucketState {
  sweep(now);
  let state = buckets.get(key);
  if (!state || state.windowMs !== rule.windowMs) {
    state = { hits: [], windowMs: rule.windowMs };
    buckets.set(key, state);
  }
  state.hits = state.hits.filter((time) => time > now - rule.windowMs);
  return state;
}

function evaluate(key: string, rule: RateLimitRule, now: number): RateLimitResult {
  const state = bucketFor(key, rule, now);
  if (state.hits.length >= rule.limit) {
    const oldest = state.hits[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  return { allowed: true, remaining: rule.limit - state.hits.length - 1, retryAfterSec: 0 };
}

export function checkRateLimit(key: string, rule: RateLimitRule, now = Date.now()): RateLimitResult {
  const result = evaluate(key, rule, now);
  if (result.allowed) bucketFor(key, rule, now).hits.push(now);
  return result;
}

export function resetRateLimits() {
  buckets.clear();
  lastSweep = 0;
}

function firstHeaderValue(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first || null;
}

export function clientIp(req: NextRequest): string {
  if (process.env.VERCEL) {
    const vercelIp = firstHeaderValue(req.headers.get("x-vercel-forwarded-for"));
    if (vercelIp) return vercelIp;
  }
  if (process.env.NETLIFY) {
    const netlifyIp = req.headers.get("x-nf-client-connection-ip")?.trim();
    if (netlifyIp) return netlifyIp;
  }
  return "unknown";
}

export function rateLimit(req: NextRequest, specs: RateLimitBucket[], now = Date.now()): NextResponse | null {
  const ip = clientIp(req);
  const keyed = specs.map((spec) => ({
    key: `${spec.name}:${ip}${spec.identifier !== undefined ? `:${spec.identifier.toLowerCase()}` : ""}`,
    rule: { limit: spec.limit, windowMs: spec.windowMs },
  }));
  let retryAfterSec = 0;
  for (const item of keyed) {
    const result = evaluate(item.key, item.rule, now);
    if (!result.allowed) retryAfterSec = Math.max(retryAfterSec, result.retryAfterSec);
  }
  if (retryAfterSec > 0) {
    const res = NextResponse.json(
      { error: `Too many requests. Try again in ${retryAfterSec} seconds.` },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
    return res;
  }
  for (const item of keyed) bucketFor(item.key, item.rule, now).hits.push(now);
  return null;
}
