"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Download,
  Loader2,
  Play,
  Plus,
  Rocket,
  Save,
  Settings2,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { defaultConfig, getNodeDef, isTriggerNode } from "@/lib/node-catalog";
import { formatRelative, statusLabel, statusTone } from "@/lib/format";
import type { PlannerResult } from "@/lib/planner";
import type { FlowEdge, FlowNode, Run, RunStep, RunWithSteps, Schedule, Workflow, WorkflowGraph } from "@/lib/types";
import { PfNodeView, type PfNode, type PfNodeData } from "./flow-node";
import { AiPanel, ConfigPanel, NodePalette, RunPanel, type EditorCredential, type EditorPlan } from "./editor-panels";

const nodeTypes = { pf: PfNodeView };
const defaultEdgeOptions = { type: "smoothstep" as const };

type PanelTab = "configure" | "run" | "ai";
type Notice = { tone: "ok" | "error" | "info"; text: string };

interface EditorProps {
  initialWorkflow: Workflow;
  credentials: EditorCredential[];
  plan: EditorPlan;
  initialSchedules: Schedule[];
  initialRuns: Run[];
  initialRun: RunWithSteps | null;
  builtFromAi: boolean;
}

function toRfNodes(graph: WorkflowGraph, steps?: Map<string, RunStep>): PfNode[] {
  return graph.nodes.map((n) => ({
    id: n.id,
    type: "pf" as const,
    position: n.position,
    data: { label: n.name, nodeType: n.type, config: n.config, status: steps?.get(n.id)?.status },
  }));
}

function toRfEdges(graph: WorkflowGraph): Edge[] {
  return graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
  }));
}

function fromRf(nodes: PfNode[], edges: Edge[]): WorkflowGraph {
  return {
    nodes: nodes.map<FlowNode>((n) => ({
      id: n.id,
      type: n.data.nodeType,
      name: n.data.label,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      config: n.data.config ?? {},
    })),
    edges: edges.map<FlowEdge>((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle ?? null,
      target: e.target,
      targetHandle: e.targetHandle ?? null,
    })),
  };
}

export function WorkflowEditor(props: EditorProps) {
  return (
    <ReactFlowProvider>
      <EditorInner {...props} />
    </ReactFlowProvider>
  );
}

function EditorInner({ initialWorkflow, credentials, plan, initialSchedules, initialRuns, initialRun, builtFromAi }: EditorProps) {
  const router = useRouter();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<PfNode>(
    toRfNodes(initialWorkflow.graph, initialRun ? new Map(initialRun.steps.map((s) => [s.nodeId, s])) : undefined),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(toRfEdges(initialWorkflow.graph));

  const [wf, setWf] = useState({
    id: initialWorkflow.id,
    name: initialWorkflow.name,
    description: initialWorkflow.description,
    status: initialWorkflow.status,
    version: initialWorkflow.version,
    webhookId: initialWorkflow.webhookId,
    updatedAt: initialWorkflow.updatedAt,
  });
  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<PanelTab>("run");
  const [sheet, setSheet] = useState<null | "nodes" | PanelTab>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(
    builtFromAi ? { tone: "ok", text: "Workflow generated. Review the steps, connect credentials, then run or publish." } : null,
  );
  const [run, setRun] = useState<RunWithSteps | null>(initialRun);
  const [runs, setRuns] = useState<Run[]>(initialRuns);
  const [schedules, setSchedules] = useState<Schedule[]>(initialSchedules);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // Mirror step status from the active run onto canvas nodes.
  useEffect(() => {
    const steps = new Map((run?.steps ?? []).map((s) => [s.nodeId, s.status]));
    setNodes((nds) => {
      let changed = false;
      const next = nds.map((n) => {
        const status = steps.get(n.id);
        if (n.data.status === status) return n;
        changed = true;
        return { ...n, data: { ...n.data, status } };
      });
      return changed ? next : nds;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  // Poll while a run is in flight so nodes and logs update live.
  useEffect(() => {
    if (!run || run.status !== "running") return;
    const id = run.id;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/runs/${id}`);
        if (!res.ok) return;
        const data = await res.json();
        setRun(data.run);
        setRuns((prev) => prev.map((r) => (r.id === id ? { ...r, ...data.run } : r)));
      } catch {
        // transient polling failure, next tick retries
      }
    }, 600);
    return () => clearInterval(timer);
  }, [run]);

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);

  const markDirty = useCallback(() => setDirty(true), []);

  const handleNodesChange = useCallback(
    (changes: Parameters<typeof onNodesChange>[0]) => {
      onNodesChange(changes);
      if (changes.some((c) => c.type === "position" || c.type === "remove" || c.type === "add")) markDirty();
      for (const c of changes) {
        if (c.type === "remove" && c.id === selectedId) setSelectedId(null);
      }
    },
    [onNodesChange, markDirty, selectedId],
  );

  const handleEdgesChange = useCallback(
    (changes: Parameters<typeof onEdgesChange>[0]) => {
      onEdgesChange(changes);
      if (changes.some((c) => c.type === "remove" || c.type === "add")) markDirty();
    },
    [onEdgesChange, markDirty],
  );

  const isValidConnection = useCallback(
    (conn: Connection | Edge) => {
      if (!conn.source || !conn.target || conn.source === conn.target) return false;
      const target = nodes.find((n) => n.id === conn.target);
      if (!target || isTriggerNode(target.data.nodeType)) return false;
      const exists = edges.some(
        (e) => e.source === conn.source && e.target === conn.target && (e.sourceHandle ?? null) === (conn.sourceHandle ?? null),
      );
      return !exists;
    },
    [nodes, edges],
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      if (!isValidConnection(conn)) {
        const target = nodes.find((n) => n.id === conn.target);
        if (target && isTriggerNode(target.data.nodeType)) setNotice({ tone: "info", text: "Triggers start a workflow, so nothing can connect into them." });
        return;
      }
      const edge: Edge = {
        id: `e_${conn.source}_${conn.sourceHandle ?? "out"}_${conn.target}_${Date.now().toString(36)}`,
        source: conn.source,
        target: conn.target,
        sourceHandle: conn.sourceHandle ?? undefined,
        targetHandle: conn.targetHandle ?? undefined,
      };
      setEdges((eds) => addEdge(edge, eds));
      markDirty();
    },
    [isValidConnection, nodes, setEdges, markDirty],
  );

  const addNode = useCallback(
    (type: string, position?: { x: number; y: number }) => {
      const existing = nodes.length;
      const pos = position ?? { x: 60 + (existing % 4) * 250, y: 70 + Math.floor(existing / 4) * 150 };
      const id = `${type.replace(/\./g, "_")}_${Math.random().toString(36).slice(2, 7)}`;
      const newNode: PfNode = {
        id,
        type: "pf",
        position: pos,
        data: { label: getNodeDef(type)?.label ?? type, nodeType: type, config: defaultConfig(type) },
        selected: false,
      };
      setNodes((nds) => [...nds.map((n) => ({ ...n, selected: false })), newNode]);
      setSelectedId(id);
      setPanel("configure");
      setSheet((s) => (s ? "configure" : s));
      markDirty();
    },
    [nodes.length, setNodes, markDirty],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const type = e.dataTransfer.getData("application/papaflow-node");
      if (!type) return;
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(type, { x: pos.x - 108, y: pos.y - 30 });
    },
    [addNode, screenToFlowPosition],
  );

  const updateSelected = useCallback(
    (patch: Partial<PfNodeData>) => {
      if (!selectedId) return;
      setNodes((nds) => nds.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } } : n)));
      markDirty();
    },
    [selectedId, setNodes, markDirty],
  );

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    const id = selectedId;
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    setSelectedId(null);
    setSheet((s) => (s === "configure" ? null : s));
    markDirty();
  }, [selectedId, setNodes, setEdges, markDirty]);

  const applyAi = useCallback(
    (result: PlannerResult) => {
      setNodes(toRfNodes(result.graph));
      setEdges(toRfEdges(result.graph));
      setSelectedId(null);
      if (!wf.name || wf.name === "Untitled workflow") {
        setWf((prev) => ({ ...prev, name: result.name, description: result.description }));
      }
      markDirty();
      setNotice({ tone: "ok", text: "Applied to the canvas. Press Save to keep it." });
      setSheet(null);
      setTimeout(() => fitView({ padding: 0.22, duration: 300 }), 60);
    },
    [setNodes, setEdges, wf.name, markDirty, fitView],
  );

  const save = useCallback(async (): Promise<boolean> => {
    setBusy("save");
    try {
      const res = await fetch(`/api/workflows/${wf.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: wf.name, description: wf.description, graph: fromRf(nodes, edges) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ tone: "error", text: data.error ?? "Could not save the workflow." });
        return false;
      }
      const saved: Workflow = data.workflow;
      setWf((prev) => ({ ...prev, name: saved.name, description: saved.description, status: saved.status, version: saved.version, webhookId: saved.webhookId, updatedAt: saved.updatedAt }));
      setDirty(false);
      setNotice({ tone: "ok", text: "Saved." });
      router.refresh();
      return true;
    } catch {
      setNotice({ tone: "error", text: "Could not reach the server. Your changes are still here — try Save again." });
      return false;
    } finally {
      setBusy(null);
    }
  }, [wf.id, wf.name, wf.description, nodes, edges, router]);

  const runWorkflow = useCallback(async () => {
    if (dirty) {
      const ok = await save();
      if (!ok) return;
    }
    setBusy("run");
    setNotice(null);
    try {
      const res = await fetch(`/api/workflows/${wf.id}/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ tone: "error", text: data.error ?? "Could not start the run." });
        setPanel("run");
        setSheet((s) => (s ? "run" : s));
        return;
      }
      const started: RunWithSteps = data.run;
      setRun(started);
      setRuns((prev) => [started, ...prev.filter((r) => r.id !== started.id)].slice(0, 20));
      setPanel("run");
      setSheet((s) => (s ? "run" : s));
      if (started.status === "error") setNotice({ tone: "error", text: started.error ?? "The run failed. Open the Run tab to see which step failed." });
    } catch {
      setNotice({ tone: "error", text: "Could not reach the server to start the run." });
    } finally {
      setBusy(null);
    }
  }, [dirty, save, wf.id]);

  const togglePublish = useCallback(async () => {
    if (dirty) {
      const ok = await save();
      if (!ok) return;
    }
    const action = wf.status === "published" ? "unpublish" : "publish";
    setBusy("publish");
    try {
      const res = await fetch(`/api/workflows/${wf.id}/publish`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ tone: "error", text: data.error ?? "Could not update the publish state." });
        return;
      }
      const updated: Workflow = data.workflow;
      setWf((prev) => ({ ...prev, status: updated.status, version: updated.version, webhookId: updated.webhookId, updatedAt: updated.updatedAt }));
      setSchedules(data.schedules ?? []);
      setNotice({
        tone: "ok",
        text: updated.status === "published" ? `Published v${updated.version}. Its webhook, form, chat and schedule triggers are now live.` : "Unpublished. External triggers are switched off.",
      });
      setPanel("run");
      router.refresh();
    } catch {
      setNotice({ tone: "error", text: "Could not reach the server." });
    } finally {
      setBusy(null);
    }
  }, [dirty, save, wf.status, wf.id, router]);

  const approve = useCallback(
    async (nodeId: string, approved: boolean) => {
      if (!run) return;
      setBusy("approve");
      try {
        const res = await fetch(`/api/runs/${run.id}/approve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nodeId, approved }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setNotice({ tone: "error", text: data.error ?? "Could not resume the run." });
          return;
        }
        setRun(data.run);
        setRuns((prev) => prev.map((r) => (r.id === data.run.id ? { ...r, ...data.run } : r)));
        setNotice({ tone: approved ? "ok" : "info", text: approved ? "Approved. The run continued from its checkpoint." : "Rejected. The run was cancelled." });
      } catch {
        setNotice({ tone: "error", text: "Could not reach the server." });
      } finally {
        setBusy(null);
      }
    },
    [run],
  );

  const selectRun = useCallback(async (runId: string) => {
    try {
      const res = await fetch(`/api/runs/${runId}`);
      if (!res.ok) return;
      const data = await res.json();
      setRun(data.run);
    } catch {
      // ignore
    }
  }, []);

  const exportWorkflow = useCallback(() => {
    const payload = { name: wf.name, description: wf.description, graph: fromRf(nodes, edges), exportedAt: new Date().toISOString(), format: "papaflow.workflow.v1" };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${wf.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [wf.name, wf.description, nodes, edges]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!busy) void save();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (!busy) void runWorkflow();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, runWorkflow, busy]);

  useEffect(() => {
    if (initialRun) {
      setTimeout(() => fitView({ padding: 0.22 }), 80);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panelContent = (which: PanelTab) => {
    if (which === "configure") {
      return selectedNode ? (
        <ConfigPanel node={selectedNode} credentials={credentials} onChange={updateSelected} onDelete={deleteSelected} onClose={() => { setSelectedId(null); setSheet(null); }} />
      ) : (
        <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
          <Settings2 size={22} className="text-muted" />
          <p className="mt-2.5 text-sm font-medium">Select a step to configure it</p>
          <p className="mt-1 max-w-[230px] text-xs text-muted">Click any node on the canvas to edit its URL, message, prompt or credential. Drag from a node&apos;s right dot to connect the next step.</p>
        </div>
      );
    }
    if (which === "run") {
      return (
        <RunPanel
          workflow={{ ...initialWorkflow, name: wf.name, status: wf.status, version: wf.version, webhookId: wf.webhookId, graph: fromRf(nodes, edges) }}
          run={run}
          runs={runs}
          schedules={schedules}
          origin={origin}
          busy={busy}
          onApprove={approve}
          onSelectRun={selectRun}
        />
      );
    }
    return <AiPanel plan={plan} onApply={applyAi} />;
  };

  const tabs: { id: PanelTab; label: string; icon: React.ReactNode }[] = [
    { id: "configure", label: "Configure", icon: <Settings2 size={14} /> },
    { id: "run", label: "Run", icon: <Play size={14} /> },
    { id: "ai", label: "AI builder", icon: <Sparkles size={14} /> },
  ];

  return (
    <div ref={wrapperRef} className="flex h-[calc(100dvh-58px)] min-h-[520px] flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Link href="/workflows" className="btn btn-ghost btn-icon btn-sm shrink-0" aria-label="Back to workflows">
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <input
                aria-label="Workflow name"
                className="min-w-0 flex-1 truncate rounded-[5px] border border-transparent bg-transparent px-1.5 py-0.5 text-[0.9375rem] font-semibold tracking-[-0.01em] hover:border-border focus:border-accent focus:outline-none"
                value={wf.name}
                onChange={(e) => {
                  setWf((p) => ({ ...p, name: e.target.value }));
                  markDirty();
                }}
              />
              <span className={`badge badge-${statusTone(wf.status)} shrink-0`}>{statusLabel(wf.status)}</span>
            </div>
            <p className="px-1.5 text-[0.6875rem] text-muted">
              v{wf.version} · {dirty ? "Unsaved changes" : "All changes saved"} <span className="hidden sm:inline">· <span className="kbd">⌘S</span> save · <span className="kbd">⌘↵</span> run</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" className="btn btn-sm sm:btn" onClick={() => void save()} disabled={busy !== null || !dirty} title="Save (⌘S)">
            {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : dirty ? <Save size={14} /> : <Check size={14} className="text-success" />}
            <span className="hidden sm:inline">Save</span>
          </button>
          <button type="button" className="btn btn-sm sm:btn" onClick={() => { setPanel("ai"); setSheet((s) => (s ? "ai" : s)); }} title="Open AI builder">
            <Sparkles size={14} className="text-accent" /> <span className="hidden md:inline">AI</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm sm:btn" onClick={() => void runWorkflow()} disabled={busy !== null || nodes.length === 0} title="Run (⌘↵)">
            {busy === "run" ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run
          </button>
          <button
            type="button"
            className={`btn btn-sm sm:btn ${wf.status === "published" ? "" : "!border-[color:var(--accent)] !text-accent hover:!bg-accent-soft"}`}
            onClick={() => void togglePublish()}
            disabled={busy !== null || nodes.length === 0}
          >
            {busy === "publish" ? <Loader2 size={14} className="animate-spin" /> : wf.status === "published" ? <Undo2 size={14} /> : <Rocket size={14} />}
            <span className="hidden sm:inline">{wf.status === "published" ? "Unpublish" : "Publish"}</span>
            <span className="sm:hidden">{wf.status === "published" ? "Unpublish" : "Publish"}</span>
          </button>
          <button type="button" className="btn btn-ghost btn-icon hidden lg:inline-flex" onClick={exportWorkflow} title="Export JSON" aria-label="Export workflow JSON">
            <Download size={16} />
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 border-b px-4 py-2 text-xs font-medium ${
            notice.tone === "error"
              ? "border-[color:var(--danger)]/30 bg-danger-soft text-danger"
              : notice.tone === "ok"
                ? "border-[color:var(--success)]/30 bg-success-soft text-success"
                : "border-border bg-surface-2 text-muted"
          }`}
        >
          {notice.tone === "error" ? <CircleAlert size={14} className="shrink-0" /> : <Check size={14} className="shrink-0" />}
          <span className="min-w-0 flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice" className="shrink-0 rounded p-0.5 hover:bg-black/10"><X size={13} /></button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[236px] shrink-0 border-r border-border bg-surface lg:block">
          <NodePalette
            plan={plan}
            onAdd={(type) => addNode(type)}
            onDragStart={(e, type) => {
              e.dataTransfer.setData("application/papaflow-node", type);
              e.dataTransfer.effectAllowed = "copy";
            }}
          />
        </aside>

        <div className="relative min-w-0 flex-1" onDrop={handleDrop} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}>
          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
              <div className="pointer-events-auto max-w-sm rounded-[12px] border border-dashed border-border-strong bg-surface/95 p-5 text-center shadow-sm backdrop-blur">
                <p className="text-sm font-semibold">Start with a trigger</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Pick <strong>Manual trigger</strong> to run from here, or add a <strong>Form</strong>, <strong>Webhook</strong>, <strong>Schedule</strong> or <strong>Chat</strong> trigger from the palette. You can also describe the workflow to the AI builder.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => addNode("trigger.manual")}>Add manual trigger</button>
                  <button type="button" className="btn btn-sm" onClick={() => { setPanel("ai"); setSheet((s) => (s ? "ai" : s)); }}>
                    <Sparkles size={13} /> Use AI builder
                  </button>
                </div>
              </div>
            </div>
          )}
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            defaultEdgeOptions={defaultEdgeOptions}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            isValidConnection={isValidConnection}
            onNodeClick={(_, node) => {
              setSelectedId(node.id);
              setPanel("configure");
              if (sheet) setSheet("configure");
            }}
            onPaneClick={() => {
              setSelectedId(null);
            }}
            fitView
            fitViewOptions={{ padding: 0.22, maxZoom: 1 }}
            minZoom={0.25}
            maxZoom={1.6}
            snapToGrid
            snapGrid={[12, 12]}
            deleteKeyCode={["Backspace", "Delete"]}
            connectionRadius={28}
            proOptions={{ hideAttribution: true }}
            className="!bg-bg"
            aria-label="Workflow canvas"
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.3} color="var(--canvas-dot)" />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              nodeColor={(n) => ((n.data as PfNodeData).nodeType.startsWith("trigger.") ? "var(--accent)" : "var(--border-strong)")}
              maskColor="color-mix(in srgb, var(--bg) 72%, transparent)"
              className="!hidden sm:!block"
            />
          </ReactFlow>
        </div>

        <aside className="hidden w-[344px] shrink-0 flex-col border-l border-border bg-surface lg:flex">
          <div className="flex border-b border-border" role="tablist" aria-label="Editor panels">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={panel === t.id}
                onClick={() => setPanel(t.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 px-2 py-2.5 text-xs font-semibold transition-colors ${
                  panel === t.id ? "border-accent text-accent" : "border-transparent text-muted hover:text-fg"
                }`}
              >
                {t.icon}
                {t.label}
                {t.id === "run" && run?.status === "waiting" && <span className="badge badge-warning !px-1.5 !py-0">!</span>}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">{panelContent(panel)}</div>
        </aside>
      </div>

      <section className="border-t border-border bg-surface px-4 py-2 lg:hidden" aria-label="Run history">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Run history</h3>
          <button type="button" className="text-xs font-semibold text-accent hover:underline" onClick={() => { setPanel("run"); setSheet("run"); }}>
            Open run panel
          </button>
        </div>
        {runs.length === 0 ? (
          <p className="mt-1 text-xs text-muted">Runs for this workflow will appear here.</p>
        ) : (
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
            {runs.slice(0, 5).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => { setPanel("run"); setSheet("run"); }}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-[0.6875rem]"
              >
                <span className={`badge badge-${statusTone(r.status)}`}>{statusLabel(r.status)}</span>
                <span className="tabular text-muted" suppressHydrationWarning>{formatRelative(r.startedAt)}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Mobile bottom bar + sheets */}
      <div className="flex items-center justify-around border-t border-border bg-surface px-2 py-1.5 lg:hidden">
        <button type="button" className="btn btn-ghost btn-sm flex-1" onClick={() => setSheet("nodes")}>
          <Plus size={15} /> Nodes
        </button>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn btn-ghost btn-sm flex-1 ${sheet === t.id ? "!bg-accent-soft !text-accent" : ""}`}
            onClick={() => {
              setPanel(t.id);
              setSheet(t.id);
            }}
          >
            {t.icon} {t.label === "AI builder" ? "AI" : t.label}
            {t.id === "run" && run?.status === "waiting" && <span className="badge badge-warning !px-1.5 !py-0">!</span>}
          </button>
        ))}
      </div>

      {sheet && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden" role="dialog" aria-modal="true" aria-label={sheet === "nodes" ? "Add nodes" : `${sheet} panel`}>
          <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close panel" onClick={() => setSheet(null)} />
          <div className="relative flex h-[74dvh] flex-col rounded-t-[16px] border-t border-border bg-surface shadow-md">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-sm font-semibold">{sheet === "nodes" ? "Add a node" : sheet === "configure" ? "Configure step" : sheet === "run" ? "Run & triggers" : "AI builder"}</span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setSheet(null)} aria-label="Close panel"><X size={16} /></button>
            </div>
            <div className="min-h-0 flex-1">
              {sheet === "nodes" ? (
                <NodePalette
                  plan={plan}
                  onAdd={(type) => {
                    addNode(type);
                    setSheet("configure");
                  }}
                  onDragStart={(e, type) => e.dataTransfer.setData("application/papaflow-node", type)}
                />
              ) : (
                panelContent(sheet)
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
