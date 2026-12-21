"use client";

import { useId } from "react";
import { ArrowRight, Check, Clock3, ShieldCheck } from "lucide-react";

function formatUsd(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function ThresholdDemo() {
  const limitId = useId();
  const amountId = useId();

  // The interactive preview reads its initial values from a tiny local state so the
  // ranges stay in sync without pulling the landing page into a client boundary.
  return <ThresholdControls limitId={limitId} amountId={amountId} />;
}

import { useState } from "react";

function ThresholdControls({ limitId, amountId }: { limitId: string; amountId: string }) {
  const [limit, setLimit] = useState(500);
  const [amount, setAmount] = useState(1240);
  const needsApproval = amount > limit;

  return (
    <div className="pf-card relative overflow-hidden p-5 shadow-[var(--pf-card-shadow-sm)] sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">Try the rule</p>
          <h3 className="mt-1.5 text-xl font-semibold tracking-[-0.03em]">When should a refund wait?</h3>
        </div>
        <span className="pf-badge hidden sm:inline-flex">Illustrative rule</span>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={limitId} className="text-[0.8125rem] font-medium text-muted">
              Auto-approve up to
            </label>
            <output htmlFor={limitId} className="pf-mono text-sm font-semibold tabular-nums text-[var(--text)]">
              {formatUsd(limit)}
            </output>
          </div>
          <input
            id={limitId}
            className="pf-range mt-2"
            type="range"
            min={100}
            max={1000}
            step={50}
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
            aria-valuetext={`${formatUsd(limit)} auto-approval limit`}
          />
          <div className="pf-mono flex justify-between text-[10px] text-muted" aria-hidden="true">
            <span>$100</span>
            <span>$1,000</span>
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={amountId} className="text-[0.8125rem] font-medium text-muted">
              This refund request
            </label>
            <output htmlFor={amountId} className="pf-mono text-sm font-semibold tabular-nums text-[var(--text)]">
              {formatUsd(amount)}
            </output>
          </div>
          <input
            id={amountId}
            className="pf-range mt-2"
            type="range"
            min={40}
            max={2500}
            step={20}
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
            aria-valuetext={`${formatUsd(amount)} refund request`}
          />
          <div className="pf-mono flex justify-between text-[10px] text-muted" aria-hidden="true">
            <span>$40</span>
            <span>$2,500</span>
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-[var(--surface-2)] p-3.5 sm:p-4">
        <div className="pf-rule-flow" aria-live="polite">
          <div className="pf-rule-node" data-state="active">
            <p className="pf-mono text-[9px] uppercase tracking-[0.1em] text-muted">Trigger</p>
            <p className="mt-1 text-[0.8125rem] font-semibold leading-tight">Refund request</p>
            <p className="pf-mono mt-1.5 text-[10px] tabular-nums text-muted">{formatUsd(amount)}</p>
          </div>
          <span className="pf-rule-arrow" aria-hidden="true">
            <ArrowRight size={15} />
          </span>
          <div className="pf-rule-node" data-state="active">
            <p className="pf-mono text-[9px] uppercase tracking-[0.1em] text-muted">Decision</p>
            <p className="mt-1 text-[0.8125rem] font-semibold leading-tight">Above {formatUsd(limit)}?</p>
            <p className="pf-mono mt-1.5 text-[10px] uppercase text-muted">{needsApproval ? "yes" : "no"}</p>
          </div>
          <span className="pf-rule-arrow" aria-hidden="true">
            <ArrowRight size={15} />
          </span>
          {needsApproval ? (
            <div className="pf-rule-node" data-state="active">
              <p className="pf-mono flex items-center gap-1 text-[9px] uppercase tracking-[0.1em] text-accent">
                <Clock3 size={10} aria-hidden="true" />
                Approval
              </p>
              <p className="mt-1 text-[0.8125rem] font-semibold leading-tight">Finance review</p>
              <p className="pf-mono mt-1.5 text-[10px] text-muted">Run waits</p>
            </div>
          ) : (
            <div className="pf-rule-node" data-state="active">
              <p className="pf-mono flex items-center gap-1 text-[9px] uppercase tracking-[0.1em] text-[var(--success)]">
                <Check size={10} aria-hidden="true" />
                Auto
              </p>
              <p className="mt-1 text-[0.8125rem] font-semibold leading-tight">Refund issued</p>
              <p className="pf-mono mt-1.5 text-[10px] text-muted">No wait</p>
            </div>
          )}
        </div>

        <div
          className="mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-3"
          style={{
            borderColor: needsApproval
              ? "color-mix(in srgb, var(--accent) 28%, var(--border))"
              : "color-mix(in srgb, var(--success) 24%, var(--border))",
            background: needsApproval ? "var(--accent-soft)" : "var(--success-soft)",
          }}
        >
          {needsApproval ? (
            <ShieldCheck size={16} className="mt-0.5 flex-none text-[var(--accent)]" aria-hidden="true" />
          ) : (
            <Check size={16} className="mt-0.5 flex-none text-[var(--success)]" aria-hidden="true" />
          )}
          <p className="text-[0.8125rem] leading-relaxed" aria-live="polite">
            {needsApproval ? (
              <>
                <strong className="font-semibold">{formatUsd(amount)} is above the {formatUsd(limit)} limit.</strong>{" "}
                The run pauses at Finance review and keeps its state until someone approves or sends it back.
              </>
            ) : (
              <>
                <strong className="font-semibold">{formatUsd(amount)} is within the {formatUsd(limit)} limit.</strong>{" "}
                The flow skips the approval step and issues the refund straight away.
              </>
            )}
          </p>
        </div>
      </div>

      <p className="pf-mono mt-4 text-[10px] leading-relaxed text-muted">
        Preview only: an If node checks the amount, and an Approval node pauses anything above your limit.
      </p>
    </div>
  );
}
