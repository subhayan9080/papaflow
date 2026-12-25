"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

const EXAMPLE_PROMPT =
  "Set up a webhook that captures incoming data from my website, scores the lead and alerts #sales on Slack.";

export function DashboardPrompt({ planName }: { planName: string }) {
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
      setError("Describe what you want to automate, for example: " + EXAMPLE_PROMPT);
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
    <form
      onSubmit={buildWithAI}
      className="card mx-auto mt-7 max-w-[900px] p-4 text-left shadow-sm sm:p-5"
    >
      <label htmlFor="dashboard-prompt" className="sr-only">
        Describe your automation
      </label>
      <textarea
        ref={inputRef}
        id="dashboard-prompt"
        rows={4}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") buildWithAI();
        }}
        placeholder="Describe your automation..."
        className="w-full resize-none bg-transparent text-[0.95rem] leading-relaxed text-fg placeholder:text-muted focus:outline-none"
        maxLength={1500}
        suppressHydrationWarning
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <span className="inline-flex items-center gap-2 text-xs text-muted">
          <Sparkles size={15} className="text-accent" aria-hidden="true" />
          AI builder · {planName}
        </span>
        <button type="submit" disabled={busy} className="btn btn-primary min-h-10 rounded-[10px] px-5 text-sm font-semibold">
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
  );
}
