"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CreditCard, FileText, GitBranch, Mail, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";

const STEPS = [
  { label: "Refund request", note: "Form trigger · 4 fields", icon: FileText, kind: "trigger" },
  { label: "Find the charge", note: "Stripe · lookup by email", icon: CreditCard, kind: "app" },
  { label: "Over $500?", note: "If · branch on amount", icon: GitBranch, kind: "core" },
  { label: "Finance review", note: "Approval · #ops-approvals", icon: ShieldCheck, kind: "gate" },
  { label: "Confirm to customer", note: "Resend · send once approved", icon: Mail, kind: "app" },
] as const;

export function BuilderChecklist() {
  const [built, setBuilt] = useState(0);
  const timers = useRef<number[]>([]);
  const reduce = usePrefersReducedMotion();

  const clearTimers = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  }, []);

  const runDraft = useCallback(() => {
    clearTimers();
    if (reduce) {
      setBuilt(STEPS.length);
      return;
    }
    setBuilt(0);
    STEPS.forEach((_, index) => {
      const timer = window.setTimeout(() => setBuilt(index + 1), 420 + index * 520);
      timers.current.push(timer);
    });
  }, [clearTimers, reduce]);

  useEffect(() => {
    runDraft();
    return clearTimers;
  }, [clearTimers, runDraft]);

  const complete = built >= STEPS.length;
  const status = complete
    ? "5 of 5 steps drafted"
    : built === 0
      ? "Reading your process"
      : `Drafting step ${built + 1} of ${STEPS.length}`;

  return (
    <div className="pf-visual flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles size={16} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-[-0.015em]">AI builder</p>
            <p className="pf-mono text-[10px] uppercase tracking-[0.1em] text-muted">Sample draft</p>
          </div>
        </div>
        <span className={complete ? "pf-badge pf-badge-ok" : "pf-badge pf-badge-accent"}>{complete ? "Draft ready" : "Building"}</span>
      </div>

      <div className="mt-4 rounded-xl rounded-tl-sm border border-border bg-[var(--surface-2)] p-3.5 sm:p-4">
        <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">You described</p>
        <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--text)] sm:text-sm">
          “When someone asks for a refund over $500, check the charge in Stripe, ask Finance in #ops-approvals, and
          email the customer once it is approved.”
        </p>
      </div>

      <ol className="mt-4 space-y-2" aria-label="Workflow steps drafted by the AI builder">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          const visible = index < built;
          const current = index === built && !complete;
          return (
            <li
              key={step.label}
              className="flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-[border-color,background-color] duration-300 ease-out"
              style={{
                borderColor: current ? "var(--accent)" : "var(--border)",
                background: visible ? "var(--surface)" : "var(--surface-2)",
                borderStyle: visible || current ? "solid" : "dashed",
              }}
            >
              <span
                className="flex h-8 w-8 flex-none items-center justify-center rounded-lg border border-border bg-[var(--surface-2)] text-muted"
                style={
                  visible
                    ? {
                        background: step.kind === "gate" ? "var(--accent)" : "var(--surface-2)",
                        borderColor: step.kind === "gate" ? "var(--accent)" : "var(--border)",
                        color: step.kind === "gate" ? "var(--accent-fg)" : "var(--text)",
                      }
                    : undefined
                }
              >
                <Icon size={15} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.8125rem] font-semibold leading-tight tracking-[-0.01em]">{step.label}</p>
                <p className="pf-mono mt-1 truncate text-[10px] leading-tight text-muted">{step.note}</p>
              </div>
              <span className="pf-mono flex-none text-[10px] font-medium text-muted" aria-hidden="true">
                {visible ? "added" : current ? "…" : "queued"}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <p className="pf-mono text-[10px] text-muted" aria-live="polite">
          {status}
        </p>
        <button
          type="button"
          onClick={runDraft}
          className="pf-mono inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted transition-colors hover:text-[var(--accent)]"
          aria-label="Replay the AI builder sample draft"
        >
          <RotateCcw size={12} aria-hidden="true" />
          Replay
        </button>
      </div>

      <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden="true">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500 ease-out"
          style={{ width: `${(built / STEPS.length) * 100}%` }}
        />
      </div>
    </div>
  );
}

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return reduce;
}
