import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { checkRateLimit, clientIp, rateLimit, resetRateLimits } from "./rate-limit";

function req(headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/test", { headers });
}

describe("rate limiting", () => {
  beforeEach(() => {
    resetRateLimits();
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NETLIFY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows up to the limit, then blocks with a retry delay using a fixed clock", () => {
    const rule = { limit: 2, windowMs: 10_000 };
    expect(checkRateLimit("k", rule, 1_000)).toMatchObject({ allowed: true, remaining: 1 });
    expect(checkRateLimit("k", rule, 1_500)).toMatchObject({ allowed: true, remaining: 0 });
    expect(checkRateLimit("k", rule, 2_000)).toEqual({ allowed: false, remaining: 0, retryAfterSec: 9 });
    expect(checkRateLimit("k", rule, 11_001)).toMatchObject({ allowed: true });
  });

  it("isolates buckets by key", () => {
    const rule = { limit: 1, windowMs: 60_000 };
    expect(checkRateLimit("a", rule, 1_000).allowed).toBe(true);
    expect(checkRateLimit("a", rule, 1_000).allowed).toBe(false);
    expect(checkRateLimit("b", rule, 1_000).allowed).toBe(true);
  });

  it("returns 429 with Retry-After and a stable error shape", () => {
    const specs = [{ name: "login", identifier: "user@example.test", limit: 1, windowMs: 60_000 }];
    expect(rateLimit(req({ "x-vercel-forwarded-for": "203.0.113.9" }), specs, 1_000)).toBeNull();
    const blocked = rateLimit(req({ "x-vercel-forwarded-for": "203.0.113.9" }), specs, 1_000);
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBe("60");
    return blocked!.json().then((body) => {
      expect(body.error).toMatch(/too many requests/i);
    });
  });

  it("uses separate buckets for IP and identifier and for different IPs", () => {
    const specs = [
      { name: "login", identifier: "a@example.test", limit: 1, windowMs: 60_000 },
      { name: "login", identifier: "b@example.test", limit: 1, windowMs: 60_000 },
    ];
    const ip1 = req({ "x-vercel-forwarded-for": "203.0.113.9" });
    const ip2 = req({ "x-vercel-forwarded-for": "203.0.113.10" });
    expect(rateLimit(ip1, specs, 1_000)).toBeNull();
    const blockedSameIp = rateLimit(ip1, specs, 1_000);
    expect(blockedSameIp?.status).toBe(429);
    expect(blockedSameIp?.headers.get("retry-after")).toBe("60");
    expect(rateLimit(ip2, specs, 1_000)).toBeNull();
  });

  it("uses only the hosting provider's guaranteed client IP header", () => {
    expect(clientIp(req({ "x-vercel-forwarded-for": " 203.0.113.9 , 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "198.51.100.4", "x-real-ip": "198.51.100.5" }))).toBe("unknown");
    expect(clientIp(req())).toBe("unknown");

    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NETLIFY", "true");
    expect(clientIp(req({ "x-nf-client-connection-ip": "198.51.100.4", "x-forwarded-for": "1.2.3.4" }))).toBe("198.51.100.4");
    expect(clientIp(req({ "x-vercel-forwarded-for": "203.0.113.9", "x-real-ip": "1.2.3.4" }))).toBe("unknown");
  });

  it("does not consume a request when another bucket is already blocked", () => {
    const specs = [
      { name: "email", identifier: "a@example.test", limit: 2, windowMs: 60_000 },
      { name: "ip", limit: 3, windowMs: 60_000 },
    ];
    const r = req({ "x-vercel-forwarded-for": "203.0.113.9" });
    expect(rateLimit(r, specs, 1_000)).toBeNull();
    expect(rateLimit(req({ "x-vercel-forwarded-for": "203.0.113.9" }), [{ name: "email", identifier: "a@example.test", limit: 2, windowMs: 60_000 }], 1_000)).toBeNull();
    const blocked = rateLimit(r, specs, 1_000);
    expect(blocked?.status).toBe(429);
    expect(checkRateLimit("ip:203.0.113.9", { limit: 3, windowMs: 60_000 }, 1_000)).toMatchObject({ allowed: true, remaining: 1 });
  });
});
