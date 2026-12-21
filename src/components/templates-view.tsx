"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Search, Sparkles } from "lucide-react";
import { getNodeDef } from "@/lib/node-catalog";
import { NodeIcon, nodeTone } from "./node-icon";

interface TemplateCard {
  id: string;
  name: string;
  description: string;
  category: string;
  featured: boolean;
  nodes: { type: string; name: string }[];
}

export function TemplatesView({ templates, used, limit }: { templates: TemplateCard[]; used: number; limit: number }) {
  const router = useRouter();
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [rankedIds, setRankedIds] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const categories = useMemo(() => ["All", ...Array.from(new Set(templates.map((t) => t.category)))], [templates]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setRankedIds(null);
      return;
    }
    setRankedIds(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ type: "template", limit: "50", q });
      if (category !== "All") params.set("category", category);
      fetch(`/api/search?${params.toString()}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : { results: [] }))
        .then((data: { results?: { id: string }[] }) => setRankedIds((data.results ?? []).map((r) => r.id)))
        .catch((err: Error) => {
          if (err.name !== "AbortError") setRankedIds([]);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, category]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q || rankedIds === null) return category === "All" ? templates : templates.filter((t) => t.category === category);
    const byId = new Map(templates.map((t) => [t.id, t]));
    return rankedIds.map((id) => byId.get(id)).filter((t): t is TemplateCard => Boolean(t));
  }, [templates, category, query, rankedIds]);
  const atLimit = used >= limit;

  async function useTemplate(t: TemplateCard) {
    setError("");
    setBusy(t.id);
    try {
      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ templateId: t.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not create a workflow from this template.");
        setBusy(null);
        return;
      }
      router.push(`/workflows/${data.workflow.id}`);
    } catch {
      setError("Could not reach the server. Try again.");
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <header>
        <p className="eyebrow">Template library</p>
        <h1 className="mt-1.5 max-w-2xl text-3xl font-semibold tracking-[-0.03em]">Start from a workflow that already works</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Each template arrives as an editable canvas with triggers, branching and connectors already wired. Add your credentials, publish, and it is live. You have used {used} of {limit} workflows on your plan.
        </p>
      </header>

      <div className="relative mt-6 max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          className="input pl-9"
          placeholder="Search templates, apps or steps"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search templates"
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Template categories">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={category === c}
            onClick={() => setCategory(c)}
            className={`min-h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors ${category === c ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-muted hover:text-fg"}`}
          >
            {c}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-4 rounded-[8px] border border-[color:var(--danger)]/30 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">{error}</p>}

      {filtered.length === 0 && (
        <p className="mt-5 rounded-[8px] border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
          No templates match that search. Try another keyword or category.
        </p>
      )}
      <ul className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((t) => (
          <li key={t.id} className="card flex flex-col overflow-hidden transition-shadow hover:shadow-md">
            <div className="flex-1 p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="badge badge-neutral">{t.category}</span>
                {t.featured && (
                  <span className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-accent">
                    <Sparkles size={12} /> Popular
                  </span>
                )}
              </div>
              <h2 className="mt-3 text-lg font-semibold tracking-[-0.015em]">{t.name}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{t.description}</p>

              <ol className="mt-4 space-y-1.5" aria-label="Steps in this template">
                {t.nodes.map((n, i) => {
                  const def = getNodeDef(n.type);
                  const tone = nodeTone(def?.category ?? "app");
                  return (
                    <li key={`${n.type}-${i}`} className="flex items-center gap-2 text-xs">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px]" style={{ background: tone.bg, color: tone.fg }}>
                        <NodeIcon name={def?.icon ?? "Circle"} size={11} />
                      </span>
                      <span className="truncate font-medium">{n.name}</span>
                      <span className="ml-auto shrink-0 font-mono text-[0.625rem] text-muted">{def?.label}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
            <div className="border-t border-border/70 p-3">
              <button type="button" className="btn btn-primary w-full" onClick={() => void useTemplate(t)} disabled={busy !== null || atLimit}>
                {busy === t.id ? <Loader2 size={15} className="animate-spin" /> : null}
                Use template <ArrowRight size={15} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {atLimit && (
        <p className="mt-4 rounded-[8px] border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
          You have reached the workflow limit for your plan. Delete a workflow on the Workflows page or upgrade in Settings to use another template.
        </p>
      )}
    </div>
  );
}
