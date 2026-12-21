"use client";

import { useId, useState } from "react";
import { Bell, Check, Clock3, Mail, ShieldCheck, Undo2 } from "lucide-react";

const FLOW_NODES = [
  { label: "Lead form", note: "Book a demo · 5 fields", position: "left-[4%] top-[5%] w-[39%]", tone: "accent" as const },
  { label: "AI Agent", note: "Scores and tiers lead", position: "right-[4%] top-[5%] w-[38%]", tone: "ink" as const },
  { label: "Hot lead?", note: "score > 50", position: "left-[29%] top-[41%] w-[42%]", tone: "accent" as const },
  { label: "Alert sales", note: "Slack · #sales-leads", position: "left-[4%] top-[75%] w-[40%]", tone: "plain" as const },
  { label: "Save to pipeline", note: "Airtable · Leads", position: "right-[4%] top-[75%] w-[40%]", tone: "plain" as const },
];

export function WorkflowMap() {
  return (
    <div className="pf-visual pf-dot-grid flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">On the canvas</p>
          <p className="mt-1 text-sm font-semibold tracking-[-0.015em]">Lead intake and routing</p>
        </div>
        <span className="pf-badge">Canvas preview</span>
      </div>

      <div className="relative mt-3 min-h-[20.5rem] flex-1 overflow-hidden rounded-xl border border-border bg-[var(--surface)]">
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path className="pf-flow-path" d="M43 13.5 C 49 13.5, 52 13, 58 13" />
          <path className="pf-flow-path" d="M80 21 C 80 32, 67 32, 61 41" />
          <path className="pf-flow-path" d="M42 57.5 C 42 67, 29 65, 25 75" />
          <path className="pf-flow-path" d="M58 57.5 C 58 67, 72 65, 76 75" />
        </svg>

        {FLOW_NODES.map((node) => (
          <div key={node.label} className={`pf-flow-node ${node.position}`} data-tone={node.tone}>
            <div className="flex items-center gap-1.5">
              <span className="pf-node-dot" data-tone={node.tone === "ink" ? "ink" : undefined} aria-hidden="true" />
              <span className="truncate text-[11px] font-semibold leading-tight tracking-[-0.01em] sm:text-xs">{node.label}</span>
            </div>
            <p
              className="pf-mono mt-1 truncate text-[9px] leading-tight sm:text-[10px]"
              style={{ color: node.tone === "ink" ? "var(--pf-light-muted)" : "var(--muted)" }}
            >
              {node.note}
            </p>
          </div>
        ))}

        <span className="pf-mono absolute left-[17%] top-[65%] hidden text-[9px] uppercase tracking-[0.08em] text-muted sm:inline">
          hot
        </span>
        <span className="pf-mono absolute right-[17%] top-[65%] hidden text-[9px] uppercase tracking-[0.08em] text-muted sm:inline">
          warm
        </span>
      </div>

      <p className="pf-mono mt-3 text-[10px] leading-relaxed text-muted">
        Warm leads skip Slack and get a nurture email through Resend.
      </p>
    </div>
  );
}

export function ApprovalNodeDemo() {
  const [notify, setNotify] = useState(true);
  const [channel, setChannel] = useState("#ops-approvals");
  const switchId = useId();
  const channelId = useId();
  const channelLabel = channel.trim() || "#ops-approvals";

  return (
    <div className="pf-visual flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <ShieldCheck size={16} aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-[-0.015em]">Approval node</p>
            <p className="pf-mono text-[10px] uppercase tracking-[0.1em] text-muted">Finance review</p>
          </div>
        </div>
        <span className="pf-badge pf-badge-accent">
          <Clock3 size={11} aria-hidden="true" />
          Waiting
        </span>
      </div>

      <div className="mt-4">
        <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Question to approve</p>
        <p className="mt-2 rounded-xl border border-border bg-[var(--surface-2)] px-3.5 py-3 font-mono text-[0.75rem] leading-relaxed text-[var(--text)]">
          Refund {"{{ $json.amount }}"} to {"{{ $json.name }}"}?
          <span className="block text-muted">Reason: {"{{ $json.reason }}"}</span>
        </p>
      </div>

      <div className="mt-4 rounded-xl border border-border p-3.5">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={switchId} className="flex cursor-pointer items-center gap-2 text-[0.8125rem] font-medium">
            <Bell size={14} className="text-muted" aria-hidden="true" />
            Notify Slack connection
          </label>
          <button
            id={switchId}
            type="button"
            role="switch"
            aria-checked={notify}
            onClick={() => setNotify((value) => !value)}
            className="relative inline-flex h-11 w-12 flex-none items-center justify-center rounded-full"
          >
            <span
              className="relative block h-6 w-11 rounded-full border transition-colors duration-200"
              style={{
                background: notify ? "var(--accent)" : "var(--surface-2)",
                borderColor: notify ? "var(--accent)" : "var(--border-strong)",
              }}
            >
              <span
                className="absolute top-0.5 block h-[1.125rem] w-[1.125rem] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out"
                style={{ transform: notify ? "translateX(1.45rem)" : "translateX(0.125rem)" }}
              />
            </span>
          </button>
        </div>

        <div className="mt-2.5">
          <label htmlFor={channelId} className="pf-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
            Slack channel
          </label>
          <input
            id={channelId}
            type="text"
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
            disabled={!notify}
            placeholder="#ops-approvals"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none transition-colors placeholder:text-muted/60 focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-muted" aria-live="polite">
          {notify ? (
            <>
              When the run reaches this step, PapaFlow posts the request to{" "}
              <span className="pf-mono font-medium text-[var(--text)]">{channelLabel}</span> and waits.
            </>
          ) : (
            "No Slack message. The request waits in Runs until someone on the team approves or sends it back."
          )}
        </p>
      </div>

      <div className="mt-auto grid gap-2 pt-4 sm:grid-cols-2">
        <div className="flex items-center gap-2 rounded-lg border border-[color-mix(in_srgb,var(--success)_24%,var(--border))] bg-[var(--success-soft)] px-3 py-2.5 text-xs font-medium text-[var(--success)]">
          <Check size={14} aria-hidden="true" />
          Approve → run continues
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-[var(--surface-2)] px-3 py-2.5 text-xs font-medium text-muted">
          <Undo2 size={14} aria-hidden="true" />
          Send back → run cancels
        </div>
      </div>
    </div>
  );
}

const RUN_STEPS = [
  { name: "Refund request", kind: "Form trigger", detail: "Amount $1,240 · Northwind Stores", duration: "0.1s" },
  { name: "Finance review", kind: "Approval", detail: "Approved by reviewer", duration: "2m 14s" },
  { name: "Confirm refund", kind: "Resend", detail: "Email delivered · message id stored", duration: "0.3s" },
];

export function RunLedger() {
  return (
    <div className="pf-visual flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">Run log</p>
          <p className="mt-1 text-sm font-semibold tracking-[-0.015em]">Approval-gated refund</p>
        </div>
        <span className="pf-badge pf-badge-ok">
          <Check size={11} aria-hidden="true" />
          Completed
        </span>
      </div>

      <ol className="mt-4 space-y-2" aria-label="Sample run steps">
        {RUN_STEPS.map((step, index) => (
          <li key={step.name} className="rounded-xl border border-border bg-[var(--surface)] p-3.5">
            <div className="flex items-start gap-3">
              <span className="pf-mono mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-lg border border-border bg-[var(--surface-2)] text-[10px] font-semibold text-muted">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className="text-[0.875rem] font-semibold tracking-[-0.01em]">{step.name}</p>
                  <span className="pf-mono text-[10px] tabular-nums text-muted">{step.duration}</span>
                </div>
                <p className="pf-mono mt-1 text-[10px] uppercase tracking-[0.08em] text-muted">{step.kind}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{step.detail}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
        <p className="pf-mono text-[10px] text-muted">Inputs, outputs and timing kept per step.</p>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-medium text-muted">
          <Mail size={12} aria-hidden="true" />
          Customer notified
        </span>
      </div>
    </div>
  );
}
