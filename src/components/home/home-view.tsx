"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUp,
  CircleAlert,
  LayoutTemplate,
  LoaderCircle,
  Paperclip,
  Plus,
  Sparkles,
  TriangleAlert,
  Wand2,
  X,
} from "lucide-react";
import type { AssistantPlan, AssistantQuestion, AssistantResult, AssistantTurn } from "@/lib/assistant";
import { AssistantPanel, type BuilderPhase } from "./assistant-panel";

const EXAMPLES = [
  "When someone submits my website form, save the entry to Airtable and email them a welcome note",
  "Every weekday at 9, summarise new support tickets with AI and post the digest to Slack",
  "When a Stripe payment fails, create a GitHub issue and alert the billing team on Slack",
];

const MAX_FILE_BYTES = 50_000;
const MAX_FILE_CHARS = 4000;

interface HomeViewProps {
  firstName: string;
  planName: string;
  aiEnabled: boolean;
}

interface Attachment {
  name: string;
  size: number;
  text: string;
  truncated: boolean;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function HomeView({ firstName, planName, aiEnabled }: HomeViewProps) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [attached, setAttached] = useState<Attachment | null>(null);
  const [attachError, setAttachError] = useState("");
  const [inputError, setInputError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [messages, setMessages] = useState<AssistantTurn[]>([]);
  const [phase, setPhase] = useState<BuilderPhase>("idle");
  const [question, setQuestion] = useState<AssistantQuestion | null>(null);
  const [plan, setPlan] = useState<AssistantPlan | null>(null);
  const [requestError, setRequestError] = useState("");
  const [planError, setPlanError] = useState("");
  const [answer, setAnswer] = useState("");
  const [lastAttempt, setLastAttempt] = useState<AssistantTurn[] | null>(null);

  const busy = phase === "asking" || phase === "creating";

  function useExample(text: string) {
    setPrompt(text);
    setInputError("");
    inputRef.current?.focus();
  }

  async function attachFile(file: File | undefined) {
    setAttachError("");
    if (!file) return;
    const textLike =
      /^text\//.test(file.type) || file.type === "application/json" || /\.(txt|md|markdown|csv|json|log|ya?ml)$/i.test(file.name);
    if (!textLike) {
      setAttachError("Attach a text file (.txt, .md, .csv or .json) with details about the automation.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setAttachError("That file is larger than 50 KB. Attach a smaller text file.");
      return;
    }
    try {
      const raw = (await file.text()).trim();
      if (!raw) {
        setAttachError("That file is empty, so there is nothing to attach.");
        return;
      }
      setAttached({ name: file.name, size: file.size, text: raw.slice(0, MAX_FILE_CHARS), truncated: raw.length > MAX_FILE_CHARS });
    } catch {
      setAttachError("That file could not be read. Try a plain text file.");
    }
  }

  async function submitMessages(nextMessages: AssistantTurn[]) {
    setInputError("");
    setRequestError("");
    setPlanError("");
    setLastAttempt(nextMessages);
    setPhase("asking");
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: nextMessages }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "The AI assistant could not answer right now. Your description is still here — try again.");
      }
      const result = data.result as AssistantResult | undefined;
      if (!result || (result.kind !== "question" && result.kind !== "plan")) {
        throw new Error("The AI assistant returned an unexpected response. Your description is still here — try again.");
      }
      if (result.kind === "question") {
        const historyText = [result.reply, result.question].filter(Boolean).join("\n\n");
        setMessages([...nextMessages, { role: "assistant", content: historyText }]);
        setQuestion(result);
        setPlan(null);
        setAnswer("");
        setPhase("question");
      } else {
        const summary = [
          result.reply,
          `Plan: ${result.name}. Steps: ${result.steps.map((s) => `${s.name} (${s.kind})`).join(" -> ")}.`,
        ]
          .filter(Boolean)
          .join(" ");
        setMessages([...nextMessages, { role: "assistant", content: summary }]);
        setPlan(result);
        setQuestion(null);
        setPhase("plan");
      }
    } catch (err) {
      setRequestError(
        err instanceof Error
          ? err.message
          : "The AI request failed. Your description is still here — try again in a moment.",
      );
      setPhase("error");
    }
  }

  async function buildWithAI(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    const text = prompt.trim();
    if (text.length < 12) {
      setInputError("Describe your automation in a few words first, for example: " + EXAMPLES[0]);
      inputRef.current?.focus();
      return;
    }
    setInputError("");
    let content = text;
    if (attached) {
      content += `\n\nAttached file (${attached.name}):\n${attached.text}`;
    }
    await submitMessages([...messages, { role: "user", content }]);
  }

  function replyWith(value: string) {
    const text = value.trim();
    if (!text || busy) return;
    setAnswer("");
    void submitMessages([...messages, { role: "user", content: text }]);
  }

  async function approvePlan() {
    if (!plan || busy) return;
    setPlanError("");
    setPhase("creating");
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: plan.name, description: plan.description, graph: plan.graph }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The workflow could not be saved. Your plan is still here — try again.");
      router.push(`/workflows/${data.workflow.id}?built=1`);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : "The workflow could not be saved. Try again.");
      setPhase("plan");
    }
  }

  function startOver() {
    setMessages([]);
    setPhase("idle");
    setQuestion(null);
    setPlan(null);
    setRequestError("");
    setPlanError("");
    setInputError("");
    setAnswer("");
    setLastAttempt(null);
    setPrompt("");
    setAttached(null);
    setAttachError("");
    inputRef.current?.focus();
  }

  const error = inputError;

  return (
    <div className="hm-wrap">
      <section className="hm-hero">
        <span className="hm-eyebrow">
          <span className="hm-eyebrow-dot" aria-hidden="true" />
          AI workflow builder
        </span>
        <h1 className="hm-title">Hi {firstName}, what are we automating?</h1>
        <p className="hm-sub">
          Describe your idea in plain English. PapaFlow plans the trigger and steps for you, then opens the
          workflow canvas for your approval before anything is published.
        </p>

        <form
          onSubmit={buildWithAI}
          className={`hm-prompt-card${error ? " has-error" : ""}`}
          aria-label="Describe an automation"
        >
          <label htmlFor="home-prompt" className="sr-only">
            Describe your automation
          </label>
          <textarea
            ref={inputRef}
            id="home-prompt"
            className="hm-textarea"
            rows={4}
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (inputError) setInputError("");
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void buildWithAI();
              }
            }}
            placeholder="Describe your automation..."
            maxLength={1500}
            aria-describedby="home-prompt-hint"
            aria-invalid={Boolean(error)}
            disabled={busy}
            suppressHydrationWarning
          />

          <div className="hm-prompt-bar">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                className="sr-only"
                accept=".txt,.md,.markdown,.csv,.json,.log,.yml,.yaml,text/plain,text/csv,application/json"
                onChange={(e) => {
                  void attachFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
                tabIndex={-1}
                aria-hidden="true"
              />
              <button
                type="button"
                className="hm-attach-btn"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                aria-label="Attach a text file with details"
              >
                <Paperclip size={14} aria-hidden="true" />
                Attach file
              </button>
              {attached && (
                <span className="hm-chip">
                  <Paperclip size={12} aria-hidden="true" />
                  <span className="hm-chip-name" title={attached.name}>
                    {attached.name}
                  </span>
                  <span className="text-muted">
                    {formatSize(attached.size)}
                    {attached.truncated ? " · first part" : ""}
                  </span>
                  <button
                    type="button"
                    className="hm-chip-x"
                    onClick={() => setAttached(null)}
                    aria-label={`Remove attached file ${attached.name}`}
                    disabled={busy}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              )}
            </div>

            <div className="hm-prompt-actions">
              <span className="hm-prompt-foot m-0 px-0">
                <Sparkles size={14} className="text-accent" aria-hidden="true" />
                <span>AI builder · {planName}</span>
              </span>
              <button type="submit" className="hm-build-btn" disabled={busy}>
                {phase === "asking" ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 size={16} aria-hidden="true" />
                )}
                {phase === "asking" ? "Planning…" : "Build"}
              </button>
              <button
                type="submit"
                className="hm-send-btn"
                disabled={busy}
                aria-label="Send description to the AI builder"
                title="Send description to the AI builder"
              >
                <ArrowUp size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {attachError && (
            <p role="alert" className="px-[18px] pb-3 text-xs font-medium text-danger">
              {attachError}
            </p>
          )}

          <div id="home-prompt-hint" className="hm-prompt-foot">
            <span>
              Press <span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> to build
            </span>
            <span>You approve the plan before any node is created</span>
          </div>
        </form>

        {error && !busy && (
          <div role="alert" className="hm-inline-error">
            <CircleAlert size={17} aria-hidden="true" />
            <div>
              <strong>Your description needs a little more detail.</strong> {error}
            </div>
          </div>
        )}

        {!aiEnabled && !error && phase === "idle" && (
          <p className="hm-prompt-foot justify-center">
            <TriangleAlert size={14} className="text-accent" aria-hidden="true" />
            The AI builder is included on Pro and Scale.{" "}
            <Link href="/settings" className="font-semibold text-accent underline">
              Compare plans
            </Link>
          </p>
        )}

        {phase !== "idle" && (
          <AssistantPanel
            phase={phase}
            question={question}
            plan={plan}
            error={requestError}
            planError={planError}
            answer={answer}
            busy={busy}
            onAnswerChange={setAnswer}
            onAnswerSubmit={replyWith}
            onOption={replyWith}
            onApprove={() => {
              void approvePlan();
            }}
            onRetry={() => {
              if (lastAttempt) void submitMessages(lastAttempt);
            }}
            onStartOver={startOver}
            onRequestChanges={(text) => {
              void submitMessages([...messages, { role: "user", content: text }]);
            }}
          />
        )}

        <div className="hm-examples" aria-label="Example prompts">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="hm-example"
              onClick={() => useExample(example)}
              disabled={busy}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{example}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="hm-start" aria-labelledby="home-start-title">
        <div className="hm-start-head">
          <h2 id="home-start-title" className="hm-section-label">
            Start from scratch
          </h2>
          <span className="hm-start-hint">Pick a starting point</span>
        </div>
        <div className="hm-cards">
          <Link href="/workflows?new=1" className="hm-card">
            <span className="hm-card-icon" aria-hidden="true">
              <Plus size={21} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="hm-card-title">
                Create a workflow
                <ArrowRight size={15} aria-hidden="true" />
              </span>
              <span className="hm-card-sub block">Build it step by step on the canvas.</span>
            </span>
          </Link>
          <Link href="/templates" className="hm-card">
            <span className="hm-card-icon" aria-hidden="true">
              <LayoutTemplate size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="hm-card-title">
                Use a template
                <ArrowRight size={15} aria-hidden="true" />
              </span>
              <span className="hm-card-sub block">Start from a ready-made workflow.</span>
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}
