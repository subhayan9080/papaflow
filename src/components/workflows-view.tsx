"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  Download,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Workflow as WorkflowIcon,
  X,
} from "lucide-react";
import type { Workflow } from "@/lib/types";
import { formatRelative, prettyJson, statusLabel, statusTone } from "@/lib/format";

interface Props {
  initialWorkflows: Workflow[];
  lastRunByWorkflow: Record<string, { status: string; startedAt: number }>;
  plan: { id: string; name: string; workflowLimit: number; aiBuilder: boolean };
  credentials: { id: string; name: string; type: string }[];
  autoNew: boolean;
  autoBuilder: boolean;
}

export function WorkflowsView({ initialWorkflows, lastRunByWorkflow, plan, autoNew, autoBuilder }: Props) {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<Workflow[]>(initialWorkflows);
  const [query, setQuery] = useState("");
  const [rankedIds, setRankedIds] = useState<string[] | null>(null);
  const [dialogOpen, setDialogOpen] = useState(autoNew);
  const [mode, setMode] = useState<"blank" | "ai">(autoBuilder ? "ai" : "blank");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Workflow | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setRankedIds(null);
      return;
    }
    setRankedIds(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?type=workflow&limit=50&q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : { results: [] }))
        .then((data: { results?: { id: string }[] }) => setRankedIds((data.results ?? []).map((r) => r.id)))
        .catch((err: Error) => {
          if (err.name !== "AbortError") setRankedIds([]);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const filtered = useMemo(() => {
    if (!query.trim() || rankedIds === null) return workflows;
    const byId = new Map(workflows.map((w) => [w.id, w]));
    return rankedIds.map((id) => byId.get(id)).filter((w): w is Workflow => Boolean(w));
  }, [workflows, query, rankedIds]);

  async function reload() {
    const res = await fetch("/api/workflows");
    if (res.ok) {
      const data = await res.json();
      setWorkflows(data.workflows);
    }
    router.refresh();
  }

  function openDialog(nextMode: "blank" | "ai") {
    setMode(nextMode);
    setError("");
    setDialogOpen(true);
  }

  async function createBlank(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy("create");
    const res = await fetch("/api/workflows", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim() || "Untitled workflow", description: description.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Could not create the workflow.");
      setBusy(null);
      return;
    }
    router.push(`/workflows/${data.workflow.id}`);
  }

  async function createWithAI(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (prompt.trim().length < 8) {
      setError("Describe what the workflow should do, for example: When a demo form is submitted, score the budget and alert #sales on Slack.");
      return;
    }
    setBusy("ai");
    try {
      const aiRes = await fetch("/api/ai/build", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }) });
      const aiData = await aiRes.json().catch(() => ({}));
      if (!aiRes.ok) {
        setError(aiData.error ?? "The AI builder could not create that workflow.");
        setBusy(null);
        return;
      }
      const wfRes = await fetch("/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: aiData.name, description: aiData.description, graph: aiData.graph }),
      });
      const wfData = await wfRes.json().catch(() => ({}));
      if (!wfRes.ok) {
        setError(wfData.error ?? "Could not save the generated workflow.");
        setBusy(null);
        return;
      }
      router.push(`/workflows/${wfData.workflow.id}?built=1`);
    } catch {
      setError("Could not reach the server. Try again.");
      setBusy(null);
    }
  }

  async function duplicate(wf: Workflow) {
    setBusy(`dup-${wf.id}`);
    const res = await fetch("/api/workflows", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `${wf.name} (copy)`, description: wf.description, graph: wf.graph }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      await reload();
    } else {
      setError(data.error ?? "Could not duplicate the workflow.");
    }
    setBusy(null);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(`del-${deleteTarget.id}`);
    const res = await fetch(`/api/workflows/${deleteTarget.id}`, { method: "DELETE" });
    if (res.ok) {
      setWorkflows((prev) => prev.filter((w) => w.id !== deleteTarget.id));
      router.refresh();
    }
    setBusy(null);
    setDeleteTarget(null);
  }

  function exportWorkflow(wf: Workflow) {
    const payload = { name: wf.name, description: wf.description, graph: wf.graph, exportedAt: new Date().toISOString(), format: "papaflow.workflow.v1" };
    const blob = new Blob([prettyJson(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${wf.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importFile(file: File) {
    setError("");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const graph = parsed.graph ?? parsed;
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: parsed.name || file.name.replace(/\.json$/i, ""), description: parsed.description || "", graph }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "That file is not a valid PapaFlow workflow.");
        return;
      }
      router.push(`/workflows/${data.workflow.id}`);
    } catch {
      setError("Could not read that file. Export a workflow from PapaFlow and try again.");
    }
  }

  const atLimit = workflows.length >= plan.workflowLimit;

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Automations</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">Workflows</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            {workflows.length} of {plan.workflowLimit} workflows on the {plan.name} plan. Publish a workflow to switch on its webhook, form, chat page and schedule.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> Import
          </button>
          <button type="button" className="btn" onClick={() => openDialog("ai")}>
            <Sparkles size={15} /> Build with AI
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openDialog("blank")} disabled={atLimit}>
            <Plus size={16} /> New workflow
          </button>
        </div>
      </header>

      {atLimit && (
        <p className="mt-4 rounded-[8px] border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
          You have reached the {plan.name} plan limit of {plan.workflowLimit} workflows. Delete one or upgrade in Settings to add more.
        </p>
      )}
      {error && !dialogOpen && (
        <p role="alert" className="mt-4 rounded-[8px] border border-[color:var(--danger)]/30 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">{error}</p>
      )}

      <div className="relative mt-6 max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          className="input pl-9"
          placeholder="Search workflows"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search workflows"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="card mt-5 px-6 py-14 text-center">
          <WorkflowIcon size={26} className="mx-auto text-muted" />
          <h2 className="mt-3 text-lg font-semibold">{workflows.length ? "No workflows match that search" : "Start your first automation"}</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted">
            {workflows.length ? "Try a different name or clear the search." : "Describe it to the AI builder or start from a blank canvas and drag in a trigger."}
          </p>
          {!workflows.length && (
            <div className="mt-5 flex justify-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => openDialog("ai")}><Sparkles size={15} /> Build with AI</button>
              <button type="button" className="btn" onClick={() => openDialog("blank")}><Plus size={15} /> Blank canvas</button>
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((wf) => {
            const last = lastRunByWorkflow[wf.id];
            return (
              <li key={wf.id} className="card group relative flex flex-col overflow-hidden transition-shadow hover:shadow-md">
                <span className={`absolute inset-y-0 left-0 w-[3px] ${wf.status === "published" ? "bg-accent" : "bg-transparent"}`} aria-hidden="true" />
                <div className="flex-1 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/workflows/${wf.id}`} className="min-w-0 text-base font-semibold leading-snug tracking-[-0.01em] hover:text-accent">
                      {wf.name}
                    </Link>
                    <span className={`badge badge-${statusTone(wf.status)} shrink-0`}>{statusLabel(wf.status)}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-sm text-muted">{wf.description || "No description yet."}</p>
                  <dl className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    <div><dt className="inline">Nodes: </dt><dd className="tabular inline font-medium text-fg">{wf.graph.nodes.length}</dd></div>
                    <div><dt className="inline">Version: </dt><dd className="tabular inline font-medium text-fg">v{wf.version}</dd></div>
                    <div><dt className="inline">Edited: </dt><dd className="inline font-medium text-fg" suppressHydrationWarning>{formatRelative(wf.updatedAt)}</dd></div>
                  </dl>
                  <div className="mt-3 min-h-[1.5rem] text-xs">
                    {last ? (
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        Last run <span className={`badge badge-${statusTone(last.status)}`}>{statusLabel(last.status)}</span> <span suppressHydrationWarning>{formatRelative(last.startedAt)}</span>
                      </span>
                    ) : (
                      <span className="text-muted">Never run yet</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 border-t border-border/70 px-3 py-2">
                  <Link href={`/workflows/${wf.id}`} className="btn btn-sm btn-ghost">Open canvas</Link>
                  <span className="flex-1" />
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" title="Duplicate" aria-label={`Duplicate ${wf.name}`} onClick={() => duplicate(wf)} disabled={busy === `dup-${wf.id}` || atLimit}>
                    <Copy size={14} />
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" title="Export JSON" aria-label={`Export ${wf.name}`} onClick={() => exportWorkflow(wf)}>
                    <Download size={14} />
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" title="Delete" aria-label={`Delete ${wf.name}`} onClick={() => setDeleteTarget(wf)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {dialogOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={mode === "ai" ? "Build a workflow with AI" : "New workflow"}>
          <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close dialog" onClick={() => busy === null && setDialogOpen(false)} />
          <div className="relative w-full max-w-[540px] rounded-t-[16px] border border-border bg-surface p-5 shadow-md sm:rounded-[16px] sm:p-6">
            <div className="flex items-center justify-between">
              <div className="inline-flex rounded-[8px] border border-border bg-surface-2 p-1" role="tablist" aria-label="Creation mode">
                <button type="button" role="tab" aria-selected={mode === "blank"} className={`rounded-[6px] px-3 py-1.5 text-xs font-semibold ${mode === "blank" ? "bg-surface text-fg shadow-sm" : "text-muted"}`} onClick={() => setMode("blank")}>
                  Blank canvas
                </button>
                <button type="button" role="tab" aria-selected={mode === "ai"} className={`inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-semibold ${mode === "ai" ? "bg-surface text-fg shadow-sm" : "text-muted"}`} onClick={() => setMode("ai")}>
                  <Sparkles size={13} /> AI builder
                </button>
              </div>
              <button type="button" className="btn btn-ghost btn-icon -mr-1" onClick={() => setDialogOpen(false)} aria-label="Close" disabled={busy !== null}>
                <X size={17} />
              </button>
            </div>

            {mode === "blank" ? (
              <form onSubmit={createBlank} className="mt-5 space-y-4">
                <div>
                  <label className="label" htmlFor="wf-name">Workflow name</label>
                  <input id="wf-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Lead intake and routing" autoFocus />
                </div>
                <div>
                  <label className="label" htmlFor="wf-desc">Description (optional)</label>
                  <textarea id="wf-desc" className="textarea prose" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What should this workflow do, and who is it for?" />
                </div>
                {error && <p role="alert" className="rounded-[6px] bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn" onClick={() => setDialogOpen(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                    {busy === "create" && <Loader2 size={15} className="animate-spin" />} Create and open canvas
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={createWithAI} className="mt-5 space-y-4">
                <div>
                  <label className="label" htmlFor="ai-prompt">Describe the workflow</label>
                  <textarea
                    id="ai-prompt"
                    className="textarea prose"
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="When a demo form is submitted, score the lead's budget. If it is more than 5000, alert #sales on Slack and approve before adding to Airtable. Otherwise send a Resend email."
                    autoFocus
                  />
                  <p className="mt-1.5 text-xs text-muted">
                    {plan.aiBuilder
                      ? "Uses your configured AI provider when a key is present, and the built-in planner otherwise."
                      : `The AI builder is included on Pro and Scale. You are on ${plan.name}, so this will be blocked until you upgrade.`}
                  </p>
                </div>
                {error && <p role="alert" className="rounded-[6px] bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn" onClick={() => setDialogOpen(false)} disabled={busy !== null}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                    {busy === "ai" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate workflow
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5" role="dialog" aria-modal="true" aria-label="Delete workflow">
          <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close dialog" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-[420px] rounded-[14px] border border-border bg-surface p-5 shadow-md">
            <h3 className="text-base font-semibold">Delete “{deleteTarget.name}”?</h3>
            <p className="mt-1.5 text-sm text-muted">This removes the workflow, its schedule and all of its run history. Published webhooks and forms for it stop working immediately. This cannot be undone.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setDeleteTarget(null)} disabled={busy !== null}>Keep it</button>
              <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={busy !== null}>
                {busy?.startsWith("del-") && <Loader2 size={15} className="animate-spin" />} Delete workflow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
