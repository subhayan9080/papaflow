import { describe, expect, it } from "vitest";
import {
  blockedIpReason,
  pinnedLookup,
  resolveAndValidateUrl,
  safeFetch,
  type PinnedTransport,
  type Resolver,
} from "./ssrf";

const PUBLIC = { address: "93.184.216.34", family: 4 as const };

describe("SSRF protection", () => {
  it("blocks loopback, private, link-local/metadata, CGNAT, reserved and mapped addresses", () => {
    const blocked = [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.5",
      "172.31.255.254",
      "192.168.0.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "240.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
      "::ffff:169.254.169.254",
      "64:ff9b::7f00:1",
    ];
    for (const ip of blocked) expect(blockedIpReason(ip), ip).not.toBeNull();
    for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
      expect(blockedIpReason(ip), ip).toBeNull();
    }
  });

  it("rejects non-http URLs, embedded credentials, local hostnames and private literals", async () => {
    await expect(resolveAndValidateUrl("file:///etc/passwd", null)).rejects.toThrow(/only http/i);
    await expect(resolveAndValidateUrl("ftp://example.com/x", null)).rejects.toThrow(/only http/i);
    await expect(resolveAndValidateUrl("http://user:pass@example.com/", null)).rejects.toThrow(/credentials/i);
    await expect(resolveAndValidateUrl("http://localhost:3000/", null)).rejects.toThrow(/blocked/i);
    await expect(resolveAndValidateUrl("http://api.localhost/", null)).rejects.toThrow(/blocked/i);
    await expect(resolveAndValidateUrl("http://metadata.google.internal/computeMetadata/v1/", null)).rejects.toThrow(/blocked/i);
    await expect(resolveAndValidateUrl("http://169.254.169.254/latest/meta-data/", null)).rejects.toThrow(/blocked/i);
    await expect(resolveAndValidateUrl("http://[::1]/", null)).rejects.toThrow(/blocked/i);
    await expect(resolveAndValidateUrl("http://10.0.0.5/", null)).rejects.toThrow(/private/i);
  });

  it("rejects a hostname when any resolved address is blocked", async () => {
    const mixed: Resolver = async () => [PUBLIC, { address: "10.0.0.5", family: 4 }];
    await expect(resolveAndValidateUrl("https://mixed.example/", mixed)).rejects.toThrow(/blocked/i);
    const privateOnly: Resolver = async () => [{ address: "192.168.1.10", family: 4 }];
    await expect(resolveAndValidateUrl("https://private.example/", privateOnly)).rejects.toThrow(/192\.168\.1\.10/);
  });

  it("allows a public target and returns the resolved address", async () => {
    const resolver: Resolver = async () => [PUBLIC];
    const target = await resolveAndValidateUrl("https://example.com/path?q=1", resolver);
    expect(target.hostname).toBe("example.com");
    expect(target.address).toEqual(PUBLIC);
    expect(target.url.toString()).toBe("https://example.com/path?q=1");
  });

  it("connects the HTTP request to the exact IP address that was validated", async () => {
    let lookups = 0;
    const resolver: Resolver = async () => {
      lookups += 1;
      return [PUBLIC];
    };
    const seen: Array<{ host: string; address: string }> = [];
    const transport: PinnedTransport = async (url, target, init) => {
      seen.push({ host: url.hostname, address: target.address });
      expect(init.method).toBe("GET");
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const res = await safeFetch("https://rebind.example/api", {}, { resolver, transport });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(lookups).toBe(1);
    expect(seen).toEqual([{ host: "rebind.example", address: PUBLIC.address }]);
  });

  it("pinned lookup always returns the checked address for any hostname", async () => {
    const lookup = pinnedLookup({ address: "93.184.216.34", family: 4 });
    const resolved = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      (lookup as (hostname: string, options: object, callback: (err: Error | null, address: string, family: number) => void) => void)(
        "rebind.example",
        {},
        (err, address, family) => (err ? reject(err) : resolve({ address, family })),
      );
    });
    expect(resolved).toEqual({ address: "93.184.216.34", family: 4 });
  });

  it("re-validates and pins every redirect hop to its own checked address", async () => {
    const addresses: Record<string, string> = {
      "first.example": "93.184.216.34",
      "second.example": "142.250.72.14",
    };
    const resolver: Resolver = async (hostname) => [{ address: addresses[hostname]!, family: 4 }];
    const seen: Array<{ host: string; address: string }> = [];
    const transport: PinnedTransport = async (url, target) => {
      seen.push({ host: url.hostname, address: target.address });
      if (url.hostname === "first.example") {
        return new Response(null, { status: 302, headers: { location: "https://second.example/final" } });
      }
      return new Response("done", { status: 200 });
    };
    const res = await safeFetch("https://first.example/start", {}, { resolver, transport });
    expect(await res.text()).toBe("done");
    expect(seen).toEqual([
      { host: "first.example", address: "93.184.216.34" },
      { host: "second.example", address: "142.250.72.14" },
    ]);
  });

  it("blocks redirects to private IPs, metadata hosts and hostnames that resolve privately", async () => {
    const resolver: Resolver = async (hostname) =>
      hostname === "public.example" ? [PUBLIC] : [{ address: "169.254.169.254", family: 4 }];
    const toMetadataHost: typeof fetch = async () =>
      new Response(null, { status: 302, headers: { location: "http://metadata.internal/latest" } });
    await expect(safeFetch("https://public.example/", {}, { fetchImpl: toMetadataHost, resolver })).rejects.toThrow(/blocked/i);

    const toLiteral: typeof fetch = async () =>
      new Response(null, { status: 307, headers: { location: "http://169.254.169.254/latest" } });
    await expect(safeFetch("https://public.example/", {}, { fetchImpl: toLiteral })).rejects.toThrow(/blocked/i);

    const toPrivateResolved: typeof fetch = async () =>
      new Response(null, { status: 302, headers: { location: "https://internal.example/admin" } });
    await expect(safeFetch("https://public.example/", {}, { fetchImpl: toPrivateResolved, resolver })).rejects.toThrow(/blocked/i);
  });

  it("stops redirect loops after three hops", async () => {
    const resolver: Resolver = async () => [PUBLIC];
    const hits: string[] = [];
    const transport: PinnedTransport = async (url) => {
      hits.push(url.pathname);
      return new Response(null, { status: 302, headers: { location: `https://loop.example${url.pathname === "/a" ? "/b" : "/a"}` } });
    };
    await expect(safeFetch("https://loop.example/a", {}, { resolver, transport })).rejects.toThrow(/too many redirects/i);
    expect(hits).toHaveLength(4);
  });

  it("switches a redirected POST to GET and drops the body", async () => {
    const resolver: Resolver = async () => [PUBLIC];
    const calls: Array<{ method?: string; body?: string; redirect?: string; contentType?: string }> = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({
        method: init?.method,
        body: init?.body as string | undefined,
        redirect: init?.redirect,
        contentType: headers["content-type"],
      });
      if (calls.length === 1) return new Response(null, { status: 303, headers: { location: "https://example.com/next" } });
      return new Response("ok", { status: 200 });
    };
    const res = await safeFetch(
      "https://example.com/start",
      { method: "POST", headers: { "content-type": "application/json", "x-keep": "1" }, body: '{"a":1}' },
      { fetchImpl, resolver },
    );
    expect(res.status).toBe(200);
    expect(calls).toEqual([
      { method: "POST", body: '{"a":1}', redirect: "manual", contentType: "application/json" },
      { method: "GET", body: undefined, redirect: "manual", contentType: undefined },
    ]);
  });
});
