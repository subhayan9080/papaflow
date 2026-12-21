"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CheckCircle2, CircleAlert, Clock3, Loader2, Minus, RotateCcw, X } from "lucide-react";
import { formatDateTime, formatDuration, prettyJson, statusLabel, statusTone } from "@/lib/format";
import type { RunStep, RunWithSteps } from "@/lib/types";

const STEP_ICON: Record<string, React.ReactNode> = {
  running: <Loader2 size={15} className="animate-spin text-accent" />,
  success: <CheckCircle2 size={15} className="text-success" />,
  error: <CircleAlert size={15} className="text-danger" />,
  waiting: <Clock3 size={15} className="text-warning" />,
  skipped: <Minus size={15} className="text-muted" />,
};

export function RunDetail({ initialRun }: { initialRun: RunWithSteps }) {
  const router = useRouter();
  const [run, setRun] = useState<RunWithSteps>(initialRun);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initialRun.steps.map((s) => [s.nodeId, s.status === "error" || s.status === "waiting"])),
  );

  useEffect(() => {
    if (run.status !== "running") return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/runs/${run.id}`);
      if (res.ok) {
        const data = await res.json();
        setRun(data.run);
      }
    }, 800);
    return () => clearInterval(timer);
  }, [run.status, run.id]);

  const waitingStep = useMemo(() => run.steps.find((s) => s.status === "waiting") ?? null, [run.steps]);
  const duration = run.finishedAt ? run.finishedAt - run.startedAt : null;
  const graphNodes = useMemo(() => new Map((run.graph?.nodes ?? []).map((n) => [n.id, n])), [run.graph]);

  async function decide(nodeId: string, approved: boolean) {
    setBusy(approved ? "approve" : "reject");
    try {
      const res = await fetch(`/api/runs/${run.id}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nodeId, approved }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ tone: "error", text: data.error ?? "Could not resume the run." });
        return;
      }
      setRun(data.run);
      setNotice({ tone: approved ? "ok" : "error", text: approved ? "Approved. The run continued from the approval step." : "Rejected. The run was cancelled." });
      router.refresh();
    } catch {
      setNotice({ tone: "error", text: "Could not reach the server." });
    } finally {
      setBusy(null);
    }
  }

  async function runAgain() {
    setBusy("rerun");
    try {
      const res = await fetch(`/api/workflows/${run.workflowId}/run`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ tone: "error", text: data.error ?? "Could not start a new run." });
        return;
      }
      router.push(`/runs/${data.run.id}`);
    } catch {
      setNotice({ tone: "error", text: "Could not reach the server." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <Link href="/runs" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-fg">
        <ArrowLeft size={14} /> All runs
      </Link>

      <header className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow">Run log</p>
          <h1 className="mt-1.5 truncate text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">{run.workflowName}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className={`badge badge-${statusTone(run.status)}`}>{statusLabel(run.status)}</span>
            <span className="capitalize">{run.trigger} trigger</span>
            <span>· v{run.workflowVersion}</span>
            <span suppressHydrationWarning>· started {formatDateTime(run.startedAt)}</span>
            <span>· took {formatDuration(duration)}</span>
          </div>
          <p className="mt-1 font-mono text-[0.625rem] text-muted">{run.id}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link href={`/workflows/${run.workflowId}`} className="btn">Open in editor</Link>
          <button type="button" className="btn btn-primary" onClick={() => void runAgain()} disabled={busy !== null}>
            {busy === "rerun" ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} Run again
          </button>
        </div>
      </header>

      {notice && (
        <p role="alert" className={`mt-4 rounded-[8px] px-3.5 py-2.5 text-xs font-medium ${notice.tone === "error" ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}>{notice.text}</p>
      )}
      {run.error && (
        <p className="mt-4 rounded-[8px] border border-[color:var(--danger)]/30 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">{run.error}</p>
      )}

      {waitingStep && (
        <section className="mt-5 rounded-[12px] border border-[color:var(--warning)]/40 bg-warning-soft p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Clock3 size={20} className="mt-0.5 shrink-0 text-warning" />
              <div>
                <h2 className="text-sm font-semibold">Waiting on “{waitingStep.nodeName}”</h2>
                <p className="mt-1 max-w-xl text-sm text-muted">
                  {String((waitingStep.output as Record<string, unknown> | null)?.message ?? "Approve this run to continue.")}
                </p>
                <p className="mt-1 text-xs text-muted">Steps before this one are complete and will not run again. Approving continues from this checkpoint.</p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" className="btn btn-danger" onClick={() => void decide(waitingStep.nodeId, false)} disabled={busy !== null}>
                {busy === "reject" ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />} Reject
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void decide(waitingStep.nodeId, true)} disabled={busy !== null}>
                {busy === "approve" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Approve and continue
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.7fr_1fr]">
        <section aria-label="Steps">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Steps</h2>
          {run.steps.length === 0 ? (
            <div className="card mt-3 px-5 py-8 text-center text-sm text-muted">No steps were recorded for this run.</div>
          ) : (
            <ol className="mt-3 space-y-2.5">
              {run.steps.map((step, i) => (
                <StepCard key={step.nodeId} index={i + 1} step={step} open={Boolean(open[step.nodeId])} onToggle={() => setOpen((o) => ({ ...o, [step.nodeId]: !o[step.nodeId] }))} nodeLabel={graphNodes.get(step.nodeId)?.name} />
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-4">
          <div className="card p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Trigger payload</h2>
            <pre className="mt-2.5 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-[6px] bg-surface-2 p-3 font-mono text-[0.6875rem] leading-relaxed">{prettyJson(run.triggerData) || "{}"}</pre>
          </div>
          <div className="card p-4 text-xs text-muted">
            <h2 className="text-xs font-semibold uppercase tracking-wider">How retries work</h2>
            <p className="mt-2 leading-relaxed">Completed steps are checkpointed. A run that pauses for approval, or a workflow you run again, never repeats a step that already succeeded.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function StepCard({ index, step, open, onToggle, nodeLabel }: { index: number; step: RunStep; open: boolean; onToggle: () => void; nodeLabel?: string }) {
  const duration = step.finishedAt ? step.finishedAt - step.startedAt : null;
  return (
    <li className={`card overflow-hidden ${step.status === "error" ? "!border-[color:var(--danger)]/45" : step.status === "waiting" ? "!border-[color:var(--warning)]/50" : ""}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/50">
        <span className="tabular w-5 shrink-0 text-[0.6875rem] font-semibold text-muted">{String(index).padStart(2, "0")}</span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2">{STEP_ICON[step.status] ?? <Minus size={15} />}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">{nodeLabel ?? step.nodeName}</span>
            <span className={`badge badge-${statusTone(step.status)}`}>{statusLabel(step.status)}</span>
            {step.branch && <span className="badge badge-neutral">branch: {step.branch}</span>}
            {step.attempt > 1 && <span className="badge badge-neutral">attempt {step.attempt}</span>}
          </span>
          <span className="mt-0.5 block font-mono text-[0.625rem] text-muted">{step.nodeType}</span>
        </span>
        <span className="tabular shrink-0 text-xs text-muted">{formatDuration(duration)}</span>
      </button>
      {open && step.status !== "skipped" && (
        <div className="grid gap-3 border-t border-border bg-surface-2/30 p-4 md:grid-cols-2">
          {step.error && (
            <div className="md:col-span-2">
              <p className="mb-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-danger">Error</p>
              <pre className="whitespace-pre-wrap break-words rounded-[6px] border border-[color:var(--danger)]/30 bg-danger-soft p-3 font-mono text-[0.6875rem] leading-relaxed text-danger">{step.error}</pre>
            </div>
          )}
          <JsonBlock title="Input" value={step.input} />
          <JsonBlock title="Output" value={step.output} />
        </div>
      )}
      {step.status === "skipped" && (
        <p className="border-t border-border px-4 py-2.5 text-xs text-muted">Skipped because the branch leading to this step was not taken.</p>
      )}
    </li>
  );
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted">{title}</p>
      {value === null || value === undefined ? (
        <p className="rounded-[6px] border border-dashed border-border px-3 py-2 text-xs text-muted">No data</p>
      ) : (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-[6px] border border-border bg-surface p-3 font-mono text-[0.6875rem] leading-relaxed">{prettyJson(value)}</pre>
      )}
    </div>
  );
}
