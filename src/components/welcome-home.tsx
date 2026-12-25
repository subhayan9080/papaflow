"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CircleHelp,
  Clock,
  ClipboardList,
  Plus,
  Sparkles,
  Webhook,
  Workflow,
} from "lucide-react";

interface WelcomeHomeProps {
  firstName: string;
  orgName: string;
  planName: string;
  workflows: number;
  workflowLimit: number;
  runs: number;
  runLimit: number;
}

const SAMPLE_PROMPT =
  "Set up a webhook that captures incoming data from my website, scores the lead and alerts #sales on Slack.";

export function WelcomeHome({ firstName, orgName, planName, workflows, workflowLimit, runs, runLimit }: WelcomeHomeProps) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function buildWithAI(event?: React.FormEvent) {
    event?.preventDefault();
    setError("");
    const text = prompt.trim();
    if (text.length < 8) {
      setError("Describe what you want to automate, for example: " + SAMPLE_PROMPT);
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const aiRes = await fetch("/api/ai/build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });
      const aiData = await aiRes.json().catch(() => ({}));
      if (!aiRes.ok) {
        setError(aiData.error ?? "The AI builder could not create that workflow.");
        setBusy(false);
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
        setBusy(false);
        return;
      }
      router.push(`/workflows/${wfData.workflow.id}?built=1`);
    } catch {
      setError("Could not reach the server. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mk-welcome relative min-h-full">
      <div className="mk-backdrop pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden="true" />

      <div className="relative mx-auto w-full max-w-[1180px] px-4 pb-14 pt-4 sm:px-8 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-semibold">
            <Building2 size={16} className="text-muted" />
            {orgName}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/help" className="btn btn-ghost btn-sm">
              <CircleHelp size={15} /> Help
            </Link>
            <Link href="/workflows?new=1" className="btn btn-sm mk-cta">
              <Plus size={15} /> Create workflow
            </Link>
          </div>
        </div>

        <section className="mx-auto mt-10 max-w-3xl text-center sm:mt-16">
          <h1 className="mk-title text-[1.9rem] font-bold leading-[1.12] tracking-[-0.035em] sm:text-[2.75rem]">
            Hi {firstName}, what are we automating?
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted">
            Describe your idea and PapaFlow&apos;s AI builder will build the workflow for you.
          </p>

          <form onSubmit={buildWithAI} className="mk-prompt mt-7 rounded-[16px] p-4 text-left sm:p-5">
            <label htmlFor="welcome-prompt" className="sr-only">
              Describe the workflow you want to automate
            </label>
            <textarea
              ref={inputRef}
              id="welcome-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") buildWithAI();
              }}
              placeholder={SAMPLE_PROMPT}
              className="w-full resize-none bg-transparent text-[0.95rem] leading-relaxed text-fg placeholder:text-muted/70 focus:outline-none"
              maxLength={1500}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <span className="rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold mk-soft-icon">Beta</span>
                <Sparkles size={15} className="text-[color:var(--mk-purple)]" aria-hidden="true" />
                <span className="text-xs text-muted">AI builder · {planName}</span>
              </span>
              <button type="submit" disabled={busy} className="btn mk-cta min-h-10 rounded-[9px] px-5 text-sm font-semibold">
                {busy ? "Building…" : "Build"}
                <Sparkles size={15} />
              </button>
            </div>
            {error && (
              <p role="alert" className="mt-3 rounded-[8px] border border-danger/30 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
                {error}{" "}
                {error.toLowerCase().includes("upgrade") && (
                  <Link href="/settings" className="font-semibold underline">
                    Open plan settings
                  </Link>
                )}
              </p>
            )}
          </form>
        </section>

        <section className="mx-auto mt-12 max-w-3xl sm:mt-16" aria-labelledby="scratch-heading">
          <h2 id="scratch-heading" className="text-sm font-semibold">
            Start from scratch
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Link href="/workflows?new=1" className="mk-card flex items-start gap-3 rounded-[12px] p-4">
              <span className="mk-soft-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]">
                <Plus size={19} />
              </span>
              <span>
                <span className="block text-sm font-semibold">Create a workflow</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">Build and run a custom workflow.</span>
              </span>
            </Link>
            <Link href="/templates" className="mk-card flex items-start gap-3 rounded-[12px] p-4">
              <span className="mk-soft-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]">
                <Sparkles size={18} />
              </span>
              <span>
                <span className="block text-sm font-semibold">Create an AI agent</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">Let AI decide and act for you.</span>
              </span>
            </Link>
            <Link
              href="/templates"
              className="mk-card flex flex-col items-start gap-3 rounded-[12px] p-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="flex items-start gap-3">
                <span className="mk-soft-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]">
                  <Workflow size={19} />
                </span>
                <span>
                  <span className="block text-sm font-semibold">Run workflows from webhooks, forms or schedules</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                    Start from a template and publish in minutes.
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5 pl-[52px] sm:pl-0" aria-hidden="true">
                <span className="mk-soft-icon flex h-8 w-8 items-center justify-center rounded-full"><Webhook size={15} /></span>
                <span className="mk-soft-icon flex h-8 w-8 items-center justify-center rounded-full"><ClipboardList size={15} /></span>
                <span className="mk-soft-icon flex h-8 w-8 items-center justify-center rounded-full"><Clock size={15} /></span>
              </span>
            </Link>
          </div>
        </section>

        <section className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted">
          <dl className="flex flex-wrap gap-x-6 gap-y-1.5">
            <div className="flex gap-1.5">
              <dt>Plan</dt>
              <dd className="font-semibold text-fg">{planName}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Workflows</dt>
              <dd className="tabular font-semibold text-fg">{workflows} / {workflowLimit}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Runs this month</dt>
              <dd className="tabular font-semibold text-fg">{runs.toLocaleString()} / {runLimit.toLocaleString()}</dd>
            </div>
          </dl>
          <Link href="/help" className="inline-flex items-center gap-1 font-semibold text-[color:var(--mk-purple)] hover:underline">
            Visit the help center <ArrowRight size={13} />
          </Link>
        </section>
      </div>
    </div>
  );
}
