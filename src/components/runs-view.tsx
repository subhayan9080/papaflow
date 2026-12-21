"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RefreshCw, Search } from "lucide-react";
import type { Run } from "@/lib/types";
import { formatDuration, formatRelative, runDuration, statusLabel, statusTone } from "@/lib/format";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "waiting", label: "Needs approval" },
  { id: "running", label: "Running" },
  { id: "success", label: "Succeeded" },
  { id: "error", label: "Failed" },
  { id: "cancelled", label: "Cancelled" },
];

export function RunsView({ initialRuns, initialStatus, initialWorkflowId }: { initialRuns: Run[]; initialStatus: string; initialWorkflowId: string }) {
  const [runs, setRuns] = useState<Run[]>(initialRuns);
  const [status, setStatus] = useState(initialStatus);
  const [workflowId, setWorkflowId] = useState(initialWorkflowId);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);

  const workflows = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of runs) map.set(r.workflowId, r.workflowName);
    return Array.from(map.entries());
  }, [runs]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: runs.length };
    for (const r of runs) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [runs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs.filter((r) => {
      if (status !== "all" && r.status !== status) return false;
      if (workflowId && r.workflowId !== workflowId) return false;
      if (q && !r.workflowName.toLowerCase().includes(q) && !r.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [runs, status, workflowId, query]);

  async function refresh() {
    setLoading(true);
    try {
      const res = await fetch("/api/runs?limit=100");
      if (res.ok) {
        const data = await res.json();
        setRuns(data.runs);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Execution history</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">Runs</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">Every run stores its trigger payload and the input, output and timing of each step, so you can see exactly where an automation paused or failed.</p>
        </div>
        <button type="button" className="btn self-start sm:self-auto" onClick={refresh} disabled={loading}>
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </header>

      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter runs by status">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={status === f.id}
              onClick={() => setStatus(f.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                status === f.id ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-muted hover:text-fg"
              }`}
            >
              {f.label}
              <span className="tabular">{counts[f.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input !min-h-9 w-full pl-8 text-xs sm:w-[200px]" placeholder="Search workflow or run ID" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search runs" />
          </div>
          <select className="select !min-h-9 w-full text-xs sm:w-[200px]" value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} aria-label="Filter by workflow">
            <option value="">All workflows</option>
            {workflows.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card mt-4 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium">{runs.length ? "No runs match these filters" : "No runs yet"}</p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
              {runs.length ? "Try another status or clear the search." : "Open a workflow and press Run, or submit one of the published forms, to see a run recorded here."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="text-[0.6875rem] uppercase tracking-wider text-muted">
                  <th className="px-5 py-3 font-semibold">Workflow</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Trigger</th>
                  <th className="px-3 py-3 font-semibold">Version</th>
                  <th className="px-3 py-3 text-right font-semibold">Duration</th>
                  <th className="px-5 py-3 text-right font-semibold">Started</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((run) => (
                  <tr key={run.id} className="border-t border-border/70 align-middle transition-colors hover:bg-surface-2/60">
                    <td className="px-5 py-3">
                      <Link href={`/runs/${run.id}`} className="block max-w-[260px] truncate font-medium hover:text-accent">{run.workflowName}</Link>
                      <span className="font-mono text-[0.625rem] text-muted">{run.id}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`badge badge-${statusTone(run.status)}`}>{statusLabel(run.status)}</span>
                      {run.error && <p className="mt-1 max-w-[260px] break-words text-[0.6875rem] text-danger">{run.error}</p>}
                    </td>
                    <td className="px-3 py-3 text-xs capitalize text-muted">{run.trigger}</td>
                    <td className="tabular px-3 py-3 text-xs text-muted">v{run.workflowVersion}</td>
                    <td className="tabular px-3 py-3 text-right text-xs text-muted">{formatDuration(runDuration(run))}</td>
                    <td className="tabular px-5 py-3 text-right text-xs text-muted" suppressHydrationWarning>{formatRelative(run.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
