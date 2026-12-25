"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  Check,
  CircleAlert,
  CircleCheck,
  GitBranch,
  LoaderCircle,
  Pencil,
  Plug,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Zap,
} from "lucide-react";
import type { AssistantPlan, AssistantQuestion, PlanStep } from "@/lib/assistant";

export type BuilderPhase = "idle" | "asking" | "question" | "plan" | "error" | "creating";

interface AssistantPanelProps {
  phase: BuilderPhase;
  question: AssistantQuestion | null;
  plan: AssistantPlan | null;
  error: string;
  planError: string;
  answer: string;
  onAnswerChange: (value: string) => void;
  onAnswerSubmit: (value: string) => void;
  onOption: (value: string) => void;
  onApprove: () => void;
  onRetry: () => void;
  onStartOver: () => void;
  onRequestChanges: (value: string) => void;
  busy: boolean;
}

function StepRow({ step, index }: { step: PlanStep; index?: number }) {
  return (
    <li className={`hm-plan-step is-${step.kind}`}>
      <span className="hm-step-index" aria-hidden="true">
        {step.kind === "trigger" ? <Zap size={14} /> : index}
      </span>
      <div className="hm-step-body">
        <div className="hm-step-top">
          <span className="hm-step-name">{step.name}</span>
          <span className="hm-step-type">{step.typeLabel}</span>
          {step.kind === "condition" && <span className="hm-step-type">Condition</span>}
        </div>
        {step.summary && <p className="hm-step-summary">{step.summary}</p>}
        {step.branches.length > 0 && (
          <div className="hm-step-branches">
            {step.branches.map((branch, i) => (
              <span key={i} className="hm-step-branch">
                <span className="hm-branch-tag">{branch.label}</span>
                <span aria-hidden="true">→</span>
                <span>{branch.targetName}</span>
              </span>
            ))}
          </div>
        )}
        {step.missing.length > 0 && (
          <span className="hm-step-needs">
            <Plug size={11} aria-hidden="true" />
            Needs {step.missing.join(", ")} connection{step.missing.length > 1 ? "s" : ""}
          </span>
        )}
      </div>
    </li>
  );
}

export function AssistantPanel({
  phase,
  question,
  plan,
  error,
  planError,
  answer,
  onAnswerChange,
  onAnswerSubmit,
  onOption,
  onApprove,
  onRetry,
  onStartOver,
  onRequestChanges,
  busy,
}: AssistantPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const replyRef = useRef<HTMLInputElement>(null);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [revise, setRevise] = useState("");

  const showQuestion = phase === "question" && question;
  const showPlan = (phase === "plan" || phase === "creating") && plan;
  const provider = (showQuestion && question.provider) || (showPlan && plan.provider) || "";

  useEffect(() => {
    const el = panelRef.current;
    if (!el || phase === "idle") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    if (phase === "question") {
      const id = window.setTimeout(() => replyRef.current?.focus({ preventScroll: true }), 60);
      return () => window.clearTimeout(id);
    }
  }, [phase, question, plan]);

  useEffect(() => {
    setReviseOpen(false);
    setRevise("");
  }, [plan]);

  const status =
    phase === "asking"
      ? "Thinking through your automation…"
      : phase === "question"
        ? "One quick question before I plan"
        : phase === "creating"
          ? "Creating your draft workflow…"
          : phase === "error"
            ? "That request didn't go through"
            : "Plan ready for your approval";

  const triggers = plan?.steps.filter((s) => s.kind === "trigger") ?? [];
  const actions = plan?.steps.filter((s) => s.kind !== "trigger") ?? [];

  return (
    <section
      ref={panelRef}
      className={`hm-assistant${phase === "error" ? " is-error" : ""}`}
      aria-label="PapaFlow AI assistant"
      aria-live="polite"
      tabIndex={-1}
    >
      <div className="hm-ai-head">
        <span className="hm-ai-avatar" aria-hidden="true">
          <Sparkles size={16} />
        </span>
        <div className="min-w-0">
          <p className="hm-ai-title">PapaFlow assistant</p>
          <p className="hm-ai-status">{status}</p>
        </div>
        {provider && <span className="hm-ai-provider">{provider}</span>}
      </div>

      {phase === "asking" && (
        <div className="hm-ai-working" role="status">
          <p className="hm-ai-working-line">
            <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            Working on a plan for you…
          </p>
          <div className="hm-ai-skeleton w-[86%]" />
          <div className="hm-ai-skeleton w-[62%]" />
          <div className="hm-ai-working-steps">
            <span className="hm-ai-working-step is-active">Reading your description</span>
            <span className="hm-ai-working-step">Choosing trigger &amp; steps</span>
            <span className="hm-ai-working-step">Checking connections</span>
          </div>
          <p className="text-xs text-muted">Nothing is created until you approve the plan.</p>
        </div>
      )}

      {phase === "question" && question && (
        <>
          <div className="hm-ai-bubble">{question.reply}</div>
          <p className="hm-ai-question">{question.question}</p>
          {question.options.length > 0 && (
            <div className="hm-ai-options" role="group" aria-label="Suggested answers">
              {question.options.map((option) => (
                <button key={option} type="button" className="hm-ai-option" onClick={() => onOption(option)} disabled={busy}>
                  {option}
                </button>
              ))}
            </div>
          )}
          <form
            className="hm-ai-reply"
            onSubmit={(e) => {
              e.preventDefault();
              if (answer.trim()) onAnswerSubmit(answer.trim());
            }}
          >
            <label htmlFor="hm-answer" className="sr-only">
              Your answer
            </label>
            <input
              ref={replyRef}
              id="hm-answer"
              value={answer}
              onChange={(e) => onAnswerChange(e.target.value)}
              placeholder="Type your answer..."
              autoComplete="off"
              disabled={busy}
            />
            <button type="submit" className="hm-ai-reply-send" disabled={busy || !answer.trim()} aria-label="Send answer">
              <ArrowUp size={18} aria-hidden="true" />
            </button>
          </form>
          <div className="hm-ai-actions">
            <span className="hm-ai-actions-spacer" />
            <button type="button" className="hm-btn hm-btn-ghost" onClick={onStartOver} disabled={busy}>
              <RotateCcw size={14} aria-hidden="true" />
              Start over
            </button>
          </div>
        </>
      )}

      {showPlan && plan && (
        <>
          <div className="hm-ai-bubble">{plan.reply}</div>

          <div className="hm-plan-head" style={{ marginTop: 14 }}>
            <div className="min-w-0 flex-1">
              <p className="hm-plan-name">{plan.name}</p>
              <p className="hm-plan-desc">{plan.description}</p>
            </div>
            <span className="hm-ready-badge">
              <ShieldCheck size={13} aria-hidden="true" />
              Needs your approval
            </span>
          </div>

          <div className="hm-plan-block">
            <p className="hm-plan-block-title">
              <Zap size={12} aria-hidden="true" />
              Trigger
            </p>
            <ol className="hm-plan-steps">
              {triggers.map((step) => (
                <StepRow key={step.id} step={step} />
              ))}
            </ol>
          </div>

          {actions.length > 0 && (
            <div className="hm-plan-block">
              <p className="hm-plan-block-title">
                <GitBranch size={12} aria-hidden="true" />
                Steps
              </p>
              <ol className="hm-plan-steps">
                {actions.map((step, i) => (
                  <StepRow key={step.id} step={step} index={i + 1} />
                ))}
              </ol>
            </div>
          )}

          {plan.missingConnections.length > 0 ? (
            <div className="hm-connections">
              <TriangleAlert size={16} aria-hidden="true" />
              <div className="min-w-0">
                <p className="hm-connections-title">
                  {plan.missingConnections.length === 1
                    ? "1 connection is needed before this can run"
                    : `${plan.missingConnections.length} connections are needed before this can run`}
                </p>
                <p>
                  You can create the draft now and connect {plan.missingConnections.length === 1 ? "it" : "them"} before publishing.
                </p>
                <div className="hm-connections-list">
                  {plan.missingConnections.map((missing) => (
                    <Link
                      key={missing.key}
                      href="/connections"
                      target="_blank"
                      rel="noreferrer"
                      className="hm-connection-link"
                      title={`Connect ${missing.label} in a new tab`}
                    >
                      <Plug size={11} aria-hidden="true" />
                      {missing.label}
                      <span className="sr-only"> for {missing.nodeName}, opens in a new tab</span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="hm-connections is-ready">
              <CircleCheck size={16} aria-hidden="true" />
              <div>
                <p className="hm-connections-title">All connections are ready</p>
                <p>This workflow can run as soon as you publish it.</p>
              </div>
            </div>
          )}

          <p className="hm-plan-note">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              Approving creates a draft workflow and opens the canvas with these nodes connected. Nothing is published until
              you review it and confirm on the canvas.
            </span>
          </p>

          {planError && (
            <div role="alert" className="hm-inline-error">
              <CircleAlert size={17} aria-hidden="true" />
              <div>
                <strong>The draft was not created.</strong> {planError}
              </div>
            </div>
          )}

          {reviseOpen && (
            <form
              className="hm-ai-reply"
              onSubmit={(e) => {
                e.preventDefault();
                const text = revise.trim();
                if (!text) return;
                setRevise("");
                setReviseOpen(false);
                onRequestChanges(text);
              }}
            >
              <label htmlFor="hm-revise" className="sr-only">
                What should change in the plan?
              </label>
              <input
                id="hm-revise"
                value={revise}
                onChange={(e) => setRevise(e.target.value)}
                placeholder="What should change? e.g. Post to #billing instead"
                autoComplete="off"
                disabled={busy}
              />
              <button type="submit" className="hm-ai-reply-send" disabled={busy || !revise.trim()} aria-label="Send change request">
                <ArrowUp size={18} aria-hidden="true" />
              </button>
            </form>
          )}

          <div className="hm-ai-actions">
            <button type="button" className="hm-btn hm-btn-primary" onClick={onApprove} disabled={busy}>
              {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
              {busy ? "Creating draft…" : "Approve & open canvas"}
            </button>
            <button
              type="button"
              className="hm-btn"
              onClick={() => setReviseOpen((v) => !v)}
              disabled={busy}
              aria-expanded={reviseOpen}
            >
              <Pencil size={14} aria-hidden="true" />
              Ask for changes
            </button>
            <span className="hm-ai-actions-spacer" />
            <button type="button" className="hm-btn hm-btn-ghost" onClick={onStartOver} disabled={busy}>
              <RotateCcw size={14} aria-hidden="true" />
              Start over
            </button>
          </div>
        </>
      )}

      {phase === "error" && (
        <>
          <div className="hm-ai-error" role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <div>
              <p className="hm-ai-error-title">The AI assistant couldn&apos;t finish that</p>
              <p className="hm-ai-error-msg">{error}</p>
              <p className="hm-ai-error-hint">
                Nothing was created. Your typed text is still in the box above, so you can edit it or try again.
              </p>
            </div>
          </div>
          <div className="hm-ai-actions">
            <button type="button" className="hm-btn hm-btn-primary" onClick={onRetry} disabled={busy}>
              <RotateCcw size={14} aria-hidden="true" />
              Try again
            </button>
            <button type="button" className="hm-btn hm-btn-ghost" onClick={onStartOver} disabled={busy}>
              Start over
            </button>
          </div>
        </>
      )}
    </section>
  );
}
