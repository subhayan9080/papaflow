"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CircleHelp,
  CreditCard,
  ExternalLink,
  Plug,
  Rocket,
  Search,
  ShieldCheck,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import { HELP_ARTICLES, HELP_CATEGORIES, type HelpArticle } from "@/lib/help";

const CATEGORY_ICONS: Record<string, typeof Rocket> = {
  "Getting started": Rocket,
  Workflows: Workflow,
  "Triggers & runs": Zap,
  "Approvals & AI": ShieldCheck,
  Connections: Plug,
  "Plans & billing": CreditCard,
};

const QUICK_LINKS = [
  { label: "Create a workflow", href: "/workflows?new=1" },
  { label: "Browse templates", href: "/templates" },
  { label: "Add a connection", href: "/connections" },
  { label: "View runs", href: "/runs" },
  { label: "Take the welcome tour", href: "/welcome" },
];

export function HelpCenter() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [openArticle, setOpenArticle] = useState<HelpArticle | null>(null);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const match = HELP_ARTICLES.find((a) => a.id === hash);
    if (match) setOpenArticle(match);
  }, []);

  useEffect(() => {
    if (!openArticle) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenArticle(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openArticle]);

  const articles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HELP_ARTICLES.filter((article) => {
      if (category !== "All" && article.category !== category) return false;
      if (!q) return true;
      const haystack = [article.title, article.summary, article.category, ...article.keywords, ...article.body, ...(article.steps ?? [])]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, category]);

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <section className="rounded-[16px] border border-border bg-surface p-6 sm:p-9">
        <span className="badge badge-warning">
          <CircleHelp size={12} /> Help center
        </span>
        <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">How can we help?</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
          Search guides for building workflows, triggers, approvals, connections and plans — or jump straight to the
          step you need.
        </p>
        <div className="relative mt-6 max-w-xl">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
          <label className="sr-only" htmlFor="help-search">Search help articles</label>
          <input
            id="help-search"
            type="search"
            className="input h-11 w-full pl-9 pr-9"
            placeholder="Search help articles, e.g. webhook secret or approvals"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-fg"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {QUICK_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="btn btn-sm">
              {link.label} <ArrowRight size={13} />
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-6" aria-label="Help categories">
        <div className="flex flex-wrap gap-2">
          {["All", ...HELP_CATEGORIES].map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat)}
                className={`min-h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                  active ? "border-accent bg-accent text-[color:var(--accent-fg)]" : "border-border bg-surface text-muted hover:text-fg"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-5" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold">
            {query.trim() ? `Results for “${query.trim()}”` : category === "All" ? "Browse all articles" : category}
          </h2>
          <span className="text-xs text-muted">
            {articles.length} {articles.length === 1 ? "article" : "articles"}
          </span>
        </div>

        {articles.length === 0 ? (
          <div className="card mt-4 flex flex-col items-center gap-2 px-5 py-10 text-center">
            <BookOpen size={22} className="text-muted" />
            <p className="text-sm font-semibold">No articles match your search</p>
            <p className="max-w-sm text-xs text-muted">
              Try a different keyword, clear the category filter, or contact support if you cannot find an answer.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setQuery("");
                  setCategory("All");
                }}
              >
                Clear filters
              </button>
              <Link href="/welcome" className="btn btn-sm btn-primary">
                Open the welcome tour
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((article) => {
              const Icon = CATEGORY_ICONS[article.category] ?? BookOpen;
              return (
                <button
                  key={article.id}
                  type="button"
                  id={article.id}
                  onClick={() => setOpenArticle(article)}
                  className="card flex h-full flex-col gap-2 p-5 text-left transition-colors hover:border-[color:var(--border-strong)]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-accent-soft text-accent">
                      <Icon size={16} />
                    </span>
                    <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted">{article.category}</span>
                  </span>
                  <span className="mt-1 text-sm font-semibold">{article.title}</span>
                  <span className="text-xs leading-relaxed text-muted">{article.summary}</span>
                  <span className="mt-auto pt-2 text-xs font-semibold text-accent">
                    Read article <ArrowRight size={12} className="inline" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-8 grid gap-3 sm:grid-cols-3" aria-label="More help">
        <Link href="/welcome" className="card flex flex-col gap-1.5 p-5 transition-colors hover:border-[color:var(--border-strong)]">
          <Rocket size={17} className="text-accent" />
          <span className="text-sm font-semibold">Welcome tour</span>
          <span className="text-xs leading-relaxed text-muted">Four steps to your first live workflow.</span>
        </Link>
        <Link href="/templates" className="card flex flex-col gap-1.5 p-5 transition-colors hover:border-[color:var(--border-strong)]">
          <Workflow size={17} className="text-accent" />
          <span className="text-sm font-semibold">Start from a template</span>
          <span className="text-xs leading-relaxed text-muted">Copy a ready-made workflow and adapt it.</span>
        </Link>
        <a
          href="https://github.com/subhayan9080/papaflow/issues"
          target="_blank"
          rel="noreferrer"
          className="card flex flex-col gap-1.5 p-5 transition-colors hover:border-[color:var(--border-strong)]"
        >
          <ExternalLink size={17} className="text-accent" />
          <span className="text-sm font-semibold">Report a problem</span>
          <span className="text-xs leading-relaxed text-muted">Open an issue on GitHub with details or a feature request.</span>
        </a>
      </section>

      {openArticle && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-6" role="presentation">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="Close article"
            onClick={() => setOpenArticle(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-article-title"
            className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-[16px] border border-border bg-surface p-6 shadow-md sm:rounded-[16px]"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-accent">{openArticle.category}</span>
                <h2 id="help-article-title" className="mt-1 text-xl font-semibold tracking-[-0.02em]">
                  {openArticle.title}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon shrink-0"
                onClick={() => setOpenArticle(null)}
                aria-label="Close article"
                autoFocus
              >
                <X size={18} />
              </button>
            </div>
            <p className="mt-2 text-sm font-medium text-fg">{openArticle.summary}</p>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted">
              {openArticle.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            {openArticle.steps && (
              <ol className="mt-4 space-y-2.5">
                {openArticle.steps.map((step, index) => (
                  <li key={step} className="flex gap-3 text-sm leading-relaxed">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[0.6875rem] font-semibold text-accent">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            )}
            {openArticle.cta && (
              <div className="mt-6 border-t border-border pt-4">
                <Link href={openArticle.cta.href} className="btn btn-primary" onClick={() => setOpenArticle(null)}>
                  {openArticle.cta.label} <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
