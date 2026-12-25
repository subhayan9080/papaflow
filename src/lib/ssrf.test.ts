import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  MAX_RESPONSE_BYTES,
  blockedIpReason,
  pinnedLookup,
  pinnedNodeRequest,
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

  it("drops Authorization, Cookie, API key headers and the body on cross-origin redirects", async () => {
    const resolver: Resolver = async () => [PUBLIC];
    const calls: Array<{ url: string; method?: string; headers: Record<string, string>; body?: unknown }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const headers = { ...((init?.headers ?? {}) as Record<string, string>) };
      calls.push({ url: String(input), method: init?.method, headers, body: init?.body });
      if (calls.length === 1) {
        return new Response(null, { status: 307, headers: { location: "https://other.example/next" } });
      }
      return new Response("ok", { status: 200 });
    };
    const res = await safeFetch(
      "https://example.com/start",
      {
        method: "POST",
        headers: {
          authorization: "Bearer secret",
          cookie: "sid=1",
          "x-api-key": "k1",
          "x-goog-api-key": "k2",
          "content-type": "application/json",
          "x-keep": "1",
        },
        body: '{"a":1}',
      },
      { fetchImpl, resolver },
    );
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[0].headers.authorization).toBe("Bearer secret");
    expect(calls[0].body).toBe('{"a":1}');
    expect(calls[1].method).toBe("GET");
    expect(calls[1].body).toBeUndefined();
    expect(calls[1].headers).toEqual({ "x-keep": "1" });
  });

  it("keeps credentials and body on same-origin redirects", async () => {
    const resolver: Resolver = async () => [PUBLIC];
    const calls: Array<{ method?: string; headers: Record<string, string>; body?: unknown }> = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      calls.push({
        method: init?.method,
        headers: { ...((init?.headers ?? {}) as Record<string, string>) },
        body: init?.body,
      });
      if (calls.length === 1) {
        return new Response(null, { status: 307, headers: { location: "https://example.com/next" } });
      }
      return new Response("ok", { status: 200 });
    };
    const res = await safeFetch(
      "https://example.com/start",
      { method: "POST", headers: { authorization: "Bearer secret", "content-type": "text/plain" }, body: "payload" },
      { fetchImpl, resolver },
    );
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1].method).toBe("POST");
    expect(calls[1].headers.authorization).toBe("Bearer secret");
    expect(calls[1].body).toBe("payload");
  });

  it("rejects HTTP responses over 5 MB compressed or decompressed", async () => {
    const big = Buffer.alloc(MAX_RESPONSE_BYTES + 1, 0x61);
    const gzipBomb = zlib.gzipSync(Buffer.alloc(MAX_RESPONSE_BYTES + 1, 0x62));
    const server = http.createServer((req, res) => {
      res.on("error", () => {});
      if (req.url === "/raw") {
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": String(big.length) });
        res.end(big);
      } else if (req.url === "/gzip") {
        res.writeHead(200, { "content-encoding": "gzip", "content-length": String(gzipBomb.length) });
        res.end(gzipBomb);
      } else {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("ok");
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = (server.address() as AddressInfo).port;
      const target = { address: "127.0.0.1", family: 4 as const };
      await expect(
        pinnedNodeRequest(new URL(`http://127.0.0.1:${port}/raw`), target, { method: "GET", headers: {} }),
      ).rejects.toThrow(/5 MB/i);
      await expect(
        pinnedNodeRequest(new URL(`http://127.0.0.1:${port}/gzip`), target, { method: "GET", headers: {} }),
      ).rejects.toThrow(/5 MB/i);
      const ok = await pinnedNodeRequest(new URL(`http://127.0.0.1:${port}/ok`), target, {
        method: "GET",
        headers: {},
      });
      expect(await ok.text()).toBe("ok");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("blocks all 6to4 (2002::/16) addresses", () => {
    for (const ip of ["2002::1", "2002:7f00:1::", "2002:c0a8:0101::1", "2002:0808:0808::1"]) {
      expect(blockedIpReason(ip), ip).not.toBeNull();
    }
    expect(blockedIpReason("2001:4860:4860::8888")).toBeNull();
  });
});
