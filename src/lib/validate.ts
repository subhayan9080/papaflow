import { getNodeDef } from "./node-catalog";
import type { FlowEdge, FlowNode, WorkflowGraph } from "./types";

export function sanitizeGraph(raw: unknown): WorkflowGraph {
  if (!raw || typeof raw !== "object") throw new Error("Graph must be an object with nodes and edges.");
  const obj = raw as { nodes?: unknown; edges?: unknown };
  if (!Array.isArray(obj.nodes)) throw new Error("Graph is missing a nodes array.");
  const nodes: FlowNode[] = [];
  const seen = new Set<string>();
  obj.nodes.forEach((rawNode, i) => {
    if (!rawNode || typeof rawNode !== "object") throw new Error(`Node ${i + 1} is not an object.`);
    const r = rawNode as Record<string, unknown>;
    const type = String(r.type ?? "");
    if (!getNodeDef(type)) throw new Error(`Unknown node type "${type}".`);
    let id = String(r.id ?? `n${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, "") || `n${i + 1}`;
    while (seen.has(id)) id = `${id}_${i + 1}`;
    seen.add(id);
    const pos = (r.position && typeof r.position === "object" ? r.position : {}) as { x?: unknown; y?: unknown };
    nodes.push({
      id,
      type,
      name: String(r.name ?? getNodeDef(type)?.label ?? type).slice(0, 80),
      position: {
        x: Number.isFinite(Number(pos.x)) ? Number(pos.x) : 260 * i,
        y: Number.isFinite(Number(pos.y)) ? Number(pos.y) : 140,
      },
      config: r.config && typeof r.config === "object" && !Array.isArray(r.config) ? (r.config as Record<string, unknown>) : {},
    });
  });
  const edges: FlowEdge[] = [];
  const seenEdges = new Set<string>();
  if (Array.isArray(obj.edges)) {
    obj.edges.forEach((rawEdge, i) => {
      if (!rawEdge || typeof rawEdge !== "object") return;
      const r = rawEdge as Record<string, unknown>;
      const source = String(r.source ?? "");
      const target = String(r.target ?? "");
      if (!seen.has(source) || !seen.has(target) || source === target) return;
      const sourceHandle = r.sourceHandle === null || r.sourceHandle === undefined ? null : String(r.sourceHandle);
      const targetHandle = r.targetHandle === null || r.targetHandle === undefined ? null : String(r.targetHandle);
      const key = `${source}->${target}:${sourceHandle ?? ""}`;
      if (seenEdges.has(key)) return;
      seenEdges.add(key);
      edges.push({ id: String(r.id ?? `e${i + 1}_${source}_${target}`), source, sourceHandle, target, targetHandle });
    });
  }
  return { nodes, edges };
}

export function validateGraphInput(raw: unknown): WorkflowGraph {
  const graph = sanitizeGraph(raw);
  const incomingTargets = new Map<string, number>();
  for (const e of graph.edges) incomingTargets.set(e.target, (incomingTargets.get(e.target) ?? 0) + 1);
  return graph;
}
