import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const specText = fs.readFileSync(path.join(root, "openapi.yaml"), "utf8");

function specOperations(): string[] {
  const operations: string[] = [];
  let inPaths = false;
  let currentPath: string | null = null;
  for (const line of specText.split(/\r?\n/)) {
    if (/^paths:\s*$/.test(line)) {
      inPaths = true;
      currentPath = null;
      continue;
    }
    if (inPaths && /^[A-Za-z0-9_-]+:\s*$/.test(line)) {
      inPaths = false;
      currentPath = null;
      continue;
    }
    if (!inPaths) continue;
    const pathMatch = /^  (\/\S+):\s*$/.exec(line);
    if (pathMatch) {
      currentPath = pathMatch[1];
      continue;
    }
    const methodMatch = /^    (get|post|put|patch|delete|head|options):\s*$/.exec(line);
    if (methodMatch && currentPath) operations.push(`${methodMatch[1].toUpperCase()} ${currentPath}`);
  }
  return operations.sort();
}

function routeFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...routeFiles(full));
    else if (entry.name === "route.ts") files.push(full);
  }
  return files;
}

function implementedOperations(): string[] {
  const appDir = path.join(root, "src", "app");
  const operations: string[] = [];
  for (const file of routeFiles(path.join(appDir, "api"))) {
    const rel = path.relative(appDir, file).replace(/\\/g, "/");
    const routePath = `/${rel.replace(/\/route\.ts$/, "").replace(/\[([^\]]+)\]/g, "{$1}")}`;
    const source = fs.readFileSync(file, "utf8");
    const matches = source.matchAll(/export\s+(?:const\s+|(?:async\s+)?function\s+)(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g);
    for (const match of matches) operations.push(`${match[1]} ${routePath}`);
  }
  return operations.sort();
}

describe("OpenAPI contract", () => {
  it("documents exactly the paths and methods implemented by the route handlers", () => {
    expect(specOperations()).toEqual(implementedOperations());
  });

  it("declares OpenAPI 3.1, auth schemes and the shared error/rate-limit shapes", () => {
    expect(specText).toMatch(/^openapi: 3\.1\.0$/m);
    expect(specText).toMatch(/^    cookieAuth:$/m);
    expect(specText).toMatch(/^    sessionHeader:$/m);
    expect(specText).toMatch(/^    Error:$/m);
    expect(specText).toMatch(/^    TooManyRequests:$/m);
    expect(specText).toMatch(/Retry-After:/);
  });

  it("documents 429 responses on the rate-limited routes", () => {
    for (const route of [
      "/api/auth/sign-in:",
      "/api/auth/sign-up:",
      "/api/hooks/{workflowId}:",
      "/api/forms/{workflowId}/{nodeId}:",
      "/api/chat/{workflowId}/{nodeId}:",
    ]) {
      const start = specText.indexOf(`  ${route}`);
      expect(start, route).toBeGreaterThanOrEqual(0);
      const next = specText.indexOf("\n  /api/", start + 1);
      const block = specText.slice(start, next === -1 ? undefined : next);
      expect(block, route).toContain('"429"');
    }
  });
});
