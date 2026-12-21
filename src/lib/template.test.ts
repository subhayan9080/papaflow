import { describe, expect, it } from "vitest";
import { parseJsonTemplate, renderString, renderValue } from "./template";
import { ruleBasedPlan } from "./planner";
import { sanitizeGraph } from "./validate";

describe("templates", () => {
  const scope = {
    $json: { name: "Maya", nested: { score: 42 }, items: [{ title: "First" }] },
    $trigger: { id: "evt_1" },
    $now: "2026-01-01T00:00:00.000Z",
  };

  it("renders nested paths, indexes and fallbacks", () => {
    expect(renderString("Hi {{ $json.name }}, score {{ $json.nested.score }}", scope)).toBe("Hi Maya, score 42");
    expect(renderString("{{ $json.items[0].title }}", scope)).toBe("First");
    expect(renderString("{{ $json.missing ?? 'fallback' }}", scope)).toBe("fallback");
    expect(renderString("{{ $json.missing }}", scope)).toBe("");
  });

  it("returns raw typed values when the whole string is one expression", () => {
    expect(renderValue("{{ $json.nested.score }}", scope)).toBe(42);
    expect(renderValue("{{ $json.missing ?? 7 }}", scope)).toBe(7);
    expect(parseJsonTemplate('{"score": "{{ $json.nested.score }}", "ok": true}', scope)).toEqual({ score: 42, ok: true });
  });

  it("throws a readable error on malformed JSON", () => {
    expect(() => parseJsonTemplate("{not json", scope)).toThrow(/Invalid JSON/);
  });
});

describe("rule-based AI builder fallback", () => {
  it("builds a connected workflow from a plain-English prompt", () => {
    const result = ruleBasedPlan("When a demo form is submitted, score the budget. If it is more than 5000, alert #sales on Slack.");
    expect(result.source).toBe("rules");
    expect(result.graph.nodes[0].type).toBe("trigger.form");
    const types = result.graph.nodes.map((n) => n.type);
    expect(types).toContain("core.if");
    expect(types).toContain("slack.send");
    // every node after the trigger has an incoming edge
    const targets = new Set(result.graph.edges.map((e) => e.target));
    for (const n of result.graph.nodes.slice(1)) expect(targets.has(n.id)).toBe(true);
  });

  it("picks a schedule trigger with a weekday cron", () => {
    const result = ruleBasedPlan("Every weekday at 9 send a digest to Slack");
    expect(result.graph.nodes[0].type).toBe("trigger.schedule");
    expect(result.graph.nodes[0].config.cron).toBe("0 9 * * 1-5");
  });
});

describe("graph validation", () => {
  it("drops edges to missing nodes and rejects unknown node types", () => {
    const graph = sanitizeGraph({
      nodes: [
        { id: "a", type: "trigger.manual" },
        { id: "b", type: "core.set" },
      ],
      edges: [
        { source: "a", target: "b" },
        { source: "a", target: "ghost" },
      ],
    });
    expect(graph.edges).toHaveLength(1);
    expect(graph.nodes[1].position.x).toBeGreaterThan(0);
    expect(() => sanitizeGraph({ nodes: [{ id: "x", type: "made.up" }], edges: [] })).toThrow(/Unknown node type/);
  });
});
