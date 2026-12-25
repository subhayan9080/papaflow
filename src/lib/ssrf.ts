import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import type { LookupFunction } from "node:net";

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;

export interface ValidatedTarget {
  url: URL;
  hostname: string;
  address: ResolvedAddress | null;
  addresses: ResolvedAddress[];
}

export interface PinnedRequestInit {
  method: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

export type PinnedTransport = (url: URL, target: ResolvedAddress, init: PinnedRequestInit) => Promise<Response>;

export interface SafeFetchOptions {
  fetchImpl?: typeof fetch;
  resolver?: Resolver;
  transport?: PinnedTransport;
  maxRedirects?: number;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export const defaultResolver: Resolver = async (hostname) => {
  const rows = await dns.lookup(hostname, { all: true, verbatim: true });
  return rows.map((row) => ({ address: row.address, family: row.family === 6 ? 6 : 4 }));
};

function stripBrackets(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "");
}

function parseIpv4(ip: string): number[] | null {
  if (!net.isIPv4(ip)) return null;
  return ip.split(".").map((part) => Number(part));
}

function expandIpv6(input: string): number[] | null {
  let ip = input.toLowerCase();
  const zone = ip.indexOf("%");
  if (zone !== -1) ip = ip.slice(0, zone);
  if (ip.includes(".")) {
    const lastColon = ip.lastIndexOf(":");
    if (lastColon === -1) return null;
    const v4 = parseIpv4(ip.slice(lastColon + 1));
    if (!v4) return null;
    const high = ((v4[0] << 8) | v4[1]).toString(16);
    const low = ((v4[2] << 8) | v4[3]).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${high}:${low}`;
  }
  const doubleIndex = ip.indexOf("::");
  let groups: string[];
  if (doubleIndex !== -1) {
    const headStr = ip.slice(0, doubleIndex);
    const tailStr = ip.slice(doubleIndex + 2);
    const head = headStr ? headStr.split(":") : [];
    const tail = tailStr ? tailStr.split(":") : [];
    const missing = 8 - head.length - tail.length;
    if (missing < 0) return null;
    groups = [...head, ...Array.from({ length: missing }, () => "0"), ...tail];
  } else {
    groups = ip.split(":");
    if (groups.length !== 8) return null;
  }
  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    const value = parseInt(group, 16);
    bytes.push((value >> 8) & 0xff, value & 0xff);
  }
  return bytes;
}

interface Ipv4Range {
  network: number;
  mask: number;
  reason: string;
}

function ipv4ToInt(bytes: number[]): number {
  return (((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0);
}

function parseIpv4Range(cidr: string, reason: string): Ipv4Range {
  const [base, prefixText] = cidr.split("/");
  const prefix = Number(prefixText);
  const baseBytes = parseIpv4(base);
  if (!baseBytes || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`Invalid IPv4 CIDR range: ${cidr}`);
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { network: (ipv4ToInt(baseBytes) & mask) >>> 0, mask, reason };
}

const BLOCKED_IPV4_RANGES: Ipv4Range[] = [
  ["0.0.0.0/8", "unspecified address"],
  ["10.0.0.0/8", "private address"],
  ["100.64.0.0/10", "carrier-grade NAT address"],
  ["127.0.0.0/8", "loopback address"],
  ["169.254.0.0/16", "link-local or cloud metadata address"],
  ["172.16.0.0/12", "private address"],
  ["192.168.0.0/16", "private address"],
  ["224.0.0.0/4", "multicast address"],
  ["240.0.0.0/4", "reserved address"],
].map(([cidr, reason]) => parseIpv4Range(cidr, reason));

function blockedIpv4Reason(bytes: number[]): string | null {
  const value = ipv4ToInt(bytes);
  for (const range of BLOCKED_IPV4_RANGES) {
    if (((value & range.mask) >>> 0) === range.network) return range.reason;
  }
  return null;
}

function blockedIpv6Reason(bytes: number[]): string | null {
  const zero = (from: number, to: number) => bytes.slice(from, to).every((value) => value === 0);
  if (zero(0, 16)) return "unspecified address";
  if (zero(0, 15) && bytes[15] === 1) return "loopback address";
  if (zero(0, 10) && bytes[10] === 0xff && bytes[11] === 0xff) return blockedIpv4Reason(bytes.slice(12));
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return "6to4 address";
  if (zero(0, 12)) return blockedIpv4Reason(bytes.slice(12));
  if (bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b && zero(4, 12)) {
    const reason = blockedIpv4Reason(bytes.slice(12));
    return reason ? `NAT64 ${reason}` : null;
  }
  if ((bytes[0] & 0xfe) === 0xfc) return "private IPv6 address (ULA)";
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return "link-local IPv6 address";
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0xc0) return "site-local IPv6 address";
  if (bytes[0] === 0xff) return "multicast IPv6 address";
  return null;
}

const IP_CLASSIFIERS: Record<number, (ip: string) => string | null> = {
  [net.isIP("127.0.0.1")]: (ip) => {
    const bytes = parseIpv4(ip);
    return bytes ? blockedIpv4Reason(bytes) : null;
  },
  [net.isIP("::1")]: (ip) => {
    const bytes = expandIpv6(ip);
    return bytes ? blockedIpv6Reason(bytes) : null;
  },
};

export function blockedIpReason(ip: string): string | null {
  const trimmed = ip.trim();
  return IP_CLASSIFIERS[net.isIP(trimmed)]?.(trimmed) ?? null;
}

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "localhost.localdomain" ||
    hostname === "ip6-localhost" ||
    hostname === "ip6-loopback" ||
    hostname === "metadata" ||
    hostname === "metadata.google.internal" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa")
  );
}

export async function resolveAndValidateUrl(rawUrl: string, resolver: Resolver | null = defaultResolver): Promise<ValidatedTarget> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("URL is not valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed.");
  }
  if (url.username || url.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }
  const hostname = stripBrackets(url.hostname).toLowerCase().replace(/\.$/, "");
  if (!hostname) throw new Error("URL is missing a hostname.");
  if (isLocalHostname(hostname)) {
    throw new Error(`Target host ${hostname} is blocked (local or internal hostname).`);
  }
  const literalFamily = net.isIP(hostname);
  if (literalFamily) {
    const reason = blockedIpReason(hostname);
    if (reason) throw new Error(`Target host ${hostname} is blocked (${reason}).`);
    const address: ResolvedAddress = { address: hostname, family: literalFamily === 6 ? 6 : 4 };
    return { url, hostname, address, addresses: [address] };
  }
  if (!resolver) return { url, hostname, address: null, addresses: [] };
  let addresses: ResolvedAddress[];
  try {
    addresses = await resolver(hostname);
  } catch (err) {
    const message = err instanceof Error && err.message ? `: ${err.message}` : "";
    throw new Error(`Could not resolve host ${hostname}${message}.`);
  }
  if (!addresses.length) throw new Error(`Could not resolve host ${hostname}.`);
  for (const address of addresses) {
    const reason = blockedIpReason(address.address);
    if (reason) throw new Error(`Target host ${hostname} resolves to blocked address ${address.address} (${reason}).`);
  }
  return { url, hostname, address: addresses[0], addresses };
}

export function pinnedLookup(target: ResolvedAddress): LookupFunction {
  return ((_hostname, optionsOrCallback, maybeCallback) => {
    const callback = (typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback) as (
      err: NodeJS.ErrnoException | null,
      address: string,
      family: number,
    ) => void;
    callback(null, target.address, target.family);
  }) as LookupFunction;
}

export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

export async function pinnedNodeRequest(url: URL, target: ResolvedAddress, init: PinnedRequestInit): Promise<Response> {
  const headers: Record<string, string> = { ...init.headers };
  const hasHeader = (name: string) => Object.keys(headers).some((key) => key.toLowerCase() === name);
  if (!hasHeader("accept-encoding")) headers["accept-encoding"] = "identity";
  if (init.body !== undefined && !hasHeader("content-length")) {
    headers["content-length"] = String(Buffer.byteLength(init.body));
  }
  const host = stripBrackets(url.hostname);
  const options: https.RequestOptions = {
    method: init.method,
    headers,
    lookup: pinnedLookup(target),
    signal: init.signal,
  };
  if (url.protocol === "https:" && !net.isIP(host)) options.servername = host;

  return new Promise<Response>((resolve, reject) => {
    const send = url.protocol === "https:" ? https.request : http.request;
    const req = send(url, options, (res) => {
      const chunks: Buffer[] = [];
      let received = 0;
      let exceeded = false;
      res.on("data", (chunk: Buffer | string) => {
        if (exceeded) return;
        const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
        received += buf.length;
        if (received > MAX_RESPONSE_BYTES) {
          exceeded = true;
          chunks.length = 0;
          res.destroy();
          req.destroy();
          reject(new Error("Response body exceeds the 5 MB limit."));
          return;
        }
        chunks.push(buf);
      });
      res.on("error", reject);
      res.on("end", () => {
        if (exceeded) return;
        try {
          const outHeaders = new Headers();
          for (const [key, value] of Object.entries(res.headers)) {
            if (Array.isArray(value)) for (const item of value) outHeaders.append(key, item);
            else if (value !== undefined) outHeaders.set(key, value);
          }
          let data = Buffer.concat(chunks);
          const encoding = (outHeaders.get("content-encoding") ?? "").toLowerCase();
          if (data.length > 0 && (encoding === "gzip" || encoding === "deflate" || encoding === "br")) {
            try {
              data =
                encoding === "gzip"
                  ? zlib.gunzipSync(data, { maxOutputLength: MAX_RESPONSE_BYTES })
                  : encoding === "deflate"
                    ? zlib.inflateSync(data, { maxOutputLength: MAX_RESPONSE_BYTES })
                    : zlib.brotliDecompressSync(data, { maxOutputLength: MAX_RESPONSE_BYTES });
              outHeaders.delete("content-encoding");
              outHeaders.delete("content-length");
            } catch (err) {
              if ((err as NodeJS.ErrnoException)?.code === "ERR_BUFFER_TOO_LARGE") {
                reject(new Error("Decompressed response body exceeds the 5 MB limit."));
                return;
              }
              // Leave the raw body when it is not actually compressed.
            }
          }
          const status = res.statusCode ?? 502;
          const noBody = status === 204 || status === 304 || init.method === "HEAD";
          resolve(new Response(noBody || data.length === 0 ? null : data, { status, headers: outHeaders }));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("error", reject);
    if (init.body !== undefined) req.write(init.body);
    req.end();
  });
}

function isSensitiveRedirectHeader(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower === "authorization" ||
    lower === "proxy-authorization" ||
    lower === "cookie" ||
    lower === "apikey" ||
    lower.includes("api-key") ||
    lower.includes("api_key")
  );
}

function redirectRequest(
  status: number,
  method: string,
  headers: Record<string, string>,
  body: string | undefined,
  crossOrigin: boolean,
) {
  if (crossOrigin) {
    const nextHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      if (!isSensitiveRedirectHeader(key) && !/^content-(type|length|encoding)$/i.test(key)) nextHeaders[key] = value;
    }
    return { method: method === "HEAD" ? "HEAD" : "GET", headers: nextHeaders, body: undefined };
  }
  if (status === 303 || ((status === 301 || status === 302) && method !== "GET" && method !== "HEAD")) {
    const nextHeaders: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      if (!/^content-(type|length)$/i.test(key)) nextHeaders[key] = value;
    }
    return { method: "GET", headers: nextHeaders, body: undefined };
  }
  return { method, headers, body };
}

export async function safeFetch(
  rawUrl: string,
  init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {},
  options: SafeFetchOptions = {},
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 3;
  const customFetch = options.fetchImpl && options.fetchImpl !== globalThis.fetch ? options.fetchImpl : null;
  const resolver = options.resolver ?? (customFetch ? null : defaultResolver);
  const transport = options.transport ?? pinnedNodeRequest;
  let currentUrl = rawUrl;
  let method = (init.method ?? "GET").toUpperCase();
  let headers = { ...(init.headers ?? {}) };
  let body = init.body;

  for (let redirects = 0; ; redirects++) {
    const target = await resolveAndValidateUrl(currentUrl, resolver);
    let res: Response;
    if (customFetch) {
      res = await customFetch(target.url.toString(), { method, headers, body, redirect: "manual", signal: init.signal });
    } else {
      if (!target.address) throw new Error(`Could not resolve host ${target.hostname}.`);
      res = await transport(target.url, target.address, { method, headers, body, signal: init.signal });
    }
    const location = REDIRECT_STATUSES.has(res.status) ? res.headers.get("location") : null;
    if (!location) return res;
    try {
      await res.body?.cancel();
    } catch {
      // ignore
    }
    if (redirects >= maxRedirects) throw new Error(`Too many redirects (max ${maxRedirects}).`);
    let nextUrl: URL;
    try {
      nextUrl = new URL(location, target.url);
    } catch {
      throw new Error("Redirect target is not a valid URL.");
    }
    const next = redirectRequest(res.status, method, headers, body, nextUrl.origin !== target.url.origin);
    method = next.method;
    headers = next.headers;
    body = next.body;
    currentUrl = nextUrl.toString();
  }
}
