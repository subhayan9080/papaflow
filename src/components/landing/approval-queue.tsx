"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowRight, Check, RotateCcw, Undo2 } from "lucide-react";

interface Evidence {
  label: string;
  flag?: boolean;
}

interface DemoRequest {
  id: string;
  team: string;
  agent: string;
  title: string;
  summary: string;
  evidence: Evidence[];
  approveLabel: string;
  approveLog: string;
  approveFollowUp?: string;
  backLog: string;
}

interface LogEntry {
  id: number;
  text: string;
  tone: "idle" | "ok" | "warn" | "stop";
}

const SAMPLE_REQUESTS: DemoRequest[] = [
  {
    id: "refund",
    team: "Billing",
    agent: "Refund workflow",
    title: "Approve a $1,240.00 refund?",
    summary: "Northwind Stores was charged twice for annual plan renewal. The agent matched both payments and drafted the refund.",
    evidence: [
      { label: "Order #4821" },
      { label: "Duplicate charge confirmed" },
      { label: "Above $500 refund limit", flag: true },
    ],
    approveLabel: "Approve refund",
    approveLog: "Approved · refund released, receipt queued",
    approveFollowUp: "Resend · confirmation sent to customer",
    backLog: "Sent back · run cancelled, no refund issued",
  },
  {
    id: "purchase-order",
    team: "Finance",
    agent: "Vendor workflow",
    title: "Approve an $18,400.00 purchase order?",
    summary: "Cedar Labs sent an annual invoice that matches the signed quote. The payee was added to the workspace this week.",
    evidence: [
      { label: "Quote and invoice match" },
      { label: "Budget: Software" },
      { label: "New payee", flag: true },
    ],
    approveLabel: "Approve order",
    approveLog: "Approved · purchase order logged, payment scheduled",
    backLog: "Sent back · vendor asked to confirm bank details",
  },
  {
    id: "access",
    team: "IT",
    agent: "Access workflow",
    title: "Grant production access for 4 hours?",
    summary: "An on-call engineer needs read access for a planned database migration. The change ticket is linked and approved.",
    evidence: [
      { label: "Change CHG-204" },
      { label: "On-call rotation confirmed" },
      { label: "Production scope", flag: true },
    ],
    approveLabel: "Grant 4-hour access",
    approveLog: "Approved · temporary role assigned, expiry set to 4h",
    approveFollowUp: "Access workflow · reminder queued before expiry",
    backLog: "Sent back · no access granted, requester notified",
  },
];

const INITIAL_LOGS: LogEntry[] = [
  { id: 1, text: "AI Agent · matched order #4821 in 0.8s", tone: "idle" },
  { id: 2, text: "Stripe · charge.duplicate received", tone: "warn" },
];

export function ApprovalQueue() {
  const reduce = useReducedMotion();
  const [queue, setQueue] = useState<DemoRequest[]>(SAMPLE_REQUESTS);
  const [logs, setLogs] = useState<LogEntry[]>(INITIAL_LOGS);
  const [stamp, setStamp] = useState<{ id: string; kind: "approve" | "back" } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const nextLogId = useRef(10);

  const clearTimers = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const addLog = useCallback((text: string, tone: LogEntry["tone"]) => {
    setLogs((current) => [{ id: nextLogId.current++, text, tone }, ...current].slice(0, 3));
  }, []);

  const decide = useCallback(
    (kind: "approve" | "back") => {
      const current = queue[0];
      if (!current || stamp) return;

      setStamp({ id: current.id, kind });
      addLog(kind === "approve" ? current.approveLog : current.backLog, kind === "approve" ? "ok" : "stop");

      const settle = window.setTimeout(
        () => {
          setQueue((items) => items.slice(1));
          setStamp(null);
          if (kind === "approve" && current.approveFollowUp) {
            const followUp = window.setTimeout(() => addLog(current.approveFollowUp!, "idle"), reduce ? 0 : 480);
            timers.current.push(followUp);
          }
        },
        reduce ? 120 : 640,
      );
      timers.current.push(settle);
    },
    [addLog, queue, reduce, stamp],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;

      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 80 || rect.top > window.innerHeight - 80) return;

      const key = event.key.toLowerCase();
      if (key === "a") {
        event.preventDefault();
        decide("approve");
      } else if (key === "r") {
        event.preventDefault();
        decide("back");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [decide]);

  function resetDemo() {
    clearTimers();
    setStamp(null);
    setQueue(SAMPLE_REQUESTS);
    setLogs(INITIAL_LOGS);
    nextLogId.current = 10;
  }

  const active = queue[0];
  const decided = stamp !== null;

  return (
    <div ref={rootRef} className="pf-frame-wrap">
      <div className="pf-frame">
        <div className="pf-frame-bar">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="pf-frame-dot" />
            <span className="pf-frame-dot" />
            <span className="pf-frame-dot" />
          </span>
          <span className="pf-mono truncate text-[11px] text-muted">Runs / approvals</span>
          <span className="pf-badge pf-badge-accent ml-auto">
            <span className="pf-live-dot" aria-hidden="true" />
            Interactive demo
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">Approval queue</p>
              <h2 className="mt-1 text-[1.35rem] font-semibold tracking-[-0.03em]">Needs your call</h2>
            </div>
            <p className="pf-mono shrink-0 text-right text-[11px] leading-relaxed text-muted">
              <span className="font-semibold tabular-nums text-[var(--text)]">{queue.length}</span> waiting
              <span className="block text-[10px] opacity-75">sample requests</span>
            </p>
          </div>

          <div className="mt-4 min-h-[22.5rem]" aria-live="polite" aria-atomic="false">
            <AnimatePresence mode="popLayout" initial={false}>
              {active ? (
                <motion.div
                  key={active.id}
                  layout
                  initial={reduce ? { y: 0 } : { y: 12 }}
                  animate={{ y: 0 }}
                  exit={reduce ? { x: 0 } : { x: 18 }}
                  transition={{ duration: reduce ? 0.01 : 0.26, ease: [0.16, 1, 0.3, 1] }}
                  className="pf-queue-item relative p-4"
                  data-active="true"
                >
                  {stamp ? (
                    <span
                      className="pf-queue-stamp"
                      style={{ color: stamp.kind === "approve" ? "var(--success)" : "var(--danger)" }}
                    >
                      {stamp.kind === "approve" ? "Approved" : "Sent back"}
                    </span>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pf-badge pf-badge-accent">{active.team}</span>
                    <span className="pf-mono text-[10px] uppercase tracking-[0.1em] text-muted">{active.agent}</span>
                  </div>

                  <h3 className="mt-2.5 pr-10 text-[1.02rem] font-semibold leading-snug tracking-[-0.02em] sm:text-[1.1rem]">
                    {active.title}
                  </h3>
                  <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted">{active.summary}</p>

                  <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="What the agent checked">
                    {active.evidence.map((item) => (
                      <li
                        key={item.label}
                        className={
                          item.flag
                            ? "inline-flex items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--accent)_26%,transparent)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-medium leading-tight text-[var(--accent)]"
                            : "inline-flex items-center gap-1 rounded-md border border-border bg-[var(--surface-2)] px-2 py-1 text-[11px] font-medium leading-tight text-muted"
                        }
                      >
                        {item.flag ? <AlertTriangle size={12} aria-hidden="true" /> : null}
                        {item.label}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
                    <button
                      type="button"
                      className="pf-btn pf-btn-secondary min-h-11 flex-1 px-3 text-[0.8125rem]"
                      onClick={() => decide("back")}
                      disabled={decided}
                    >
                      <Undo2 size={15} aria-hidden="true" />
                      Send back
                      <span className="pf-kbd hidden sm:inline-flex">R</span>
                    </button>
                    <button
                      type="button"
                      className="pf-btn pf-btn-primary min-h-11 flex-1 px-3 text-[0.8125rem]"
                      onClick={() => decide("approve")}
                      disabled={decided}
                    >
                      {active.approveLabel}
                      <ArrowRight size={15} aria-hidden="true" />
                      <span className="pf-kbd hidden sm:inline-flex">A</span>
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="empty"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex min-h-[22.5rem] flex-col items-center justify-center px-4 text-center"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
                    <Check size={22} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold tracking-[-0.02em]">Queue clear.</h3>
                  <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted">
                    Approved runs kept moving. Sent-back runs stopped before the next step.
                  </p>
                  <button type="button" className="pf-btn pf-btn-secondary mt-5" onClick={resetDemo}>
                    <RotateCcw size={15} aria-hidden="true" />
                    Refill demo queue
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {queue.length > 1 ? (
              <div className="mt-2 space-y-2" aria-label="More requests waiting">
                {queue.slice(1).map((item, index) => (
                  <div key={item.id} className="pf-queue-item flex items-center gap-3 px-3.5 py-3">
                    <span className="pf-mono flex h-6 w-6 flex-none items-center justify-center rounded-md border border-border bg-[var(--surface)] text-[10px] font-semibold text-muted">
                      {String(index + 2).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.8125rem] font-medium text-[var(--text)]">{item.title}</p>
                      <p className="pf-mono mt-0.5 text-[10px] uppercase tracking-[0.08em] text-muted">{item.team}</p>
                    </div>
                    <span className="pf-badge hidden sm:inline-flex">Waiting</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="mt-4 border-t border-border pt-3.5">
            <div className="flex items-center justify-between gap-3">
              <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Meanwhile, the run keeps moving
              </p>
              <span className="pf-mono text-[10px] text-muted/80">live log</span>
            </div>
            <div className="mt-2.5 space-y-1.5" aria-label="Run log">
              {logs.map((entry) => (
                <div key={entry.id} className="pf-log-row">
                  <span className="pf-log-mark" data-tone={entry.tone} aria-hidden="true" />
                  <span>{entry.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mx-auto mt-4 max-w-[31rem] px-1 text-center text-xs leading-relaxed text-muted">
        Approve or send back with the buttons, or press <span className="pf-kbd">A</span> /{" "}
        <span className="pf-kbd">R</span> while this card is on screen.
      </p>
    </div>
  );
}
