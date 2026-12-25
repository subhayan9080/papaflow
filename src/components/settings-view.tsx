"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Sparkles } from "lucide-react";
import type { Member, Org, PlanId } from "@/lib/types";
import type { PlanDef } from "@/lib/plans";

interface Props {
  org: { id: string; name: string; plan: PlanId };
  user: { name: string; email: string; role: string };
  members: Member[];
  plans: PlanDef[];
  usage: { runs: number; workflows: number; credentials: number };
  limits: { runs: number; workflows: number; credentials: number };
  aiProvider: string | null;
  planChangesLocked: boolean;
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular text-xs text-muted"><strong className="font-semibold text-fg">{used.toLocaleString()}</strong> / {limit.toLocaleString()}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} usage`}>
        <div className={`h-full rounded-full transition-[width] duration-300 ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-accent"}`} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
      <p className="mt-1 text-[0.6875rem] text-muted">{pct}% of the monthly allowance used</p>
    </div>
  );
}

export function SettingsView({ org, user, members, plans, usage, limits, aiProvider, planChangesLocked }: Props) {
  const router = useRouter();
  const isOwner = user.role === "owner";
  const canChangePlan = isOwner && !planChangesLocked;
  const [name, setName] = useState(org.name);
  const [plan, setPlan] = useState<PlanId>(org.plan);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setNotice(null);
    if (name.trim().length < 2) return setNotice({ tone: "error", text: "Workspace name must be at least 2 characters." });
    setBusy("name");
    const res = await fetch("/api/org", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setNotice({ tone: "error", text: data.error ?? "Could not save the name." });
    else {
      setNotice({ tone: "ok", text: "Workspace name saved." });
      router.refresh();
    }
    setBusy(null);
  }

  async function changePlan(next: PlanId) {
    if (!canChangePlan || next === plan || busy) return;
    setNotice(null);
    setBusy(`plan-${next}`);
    const res = await fetch("/api/org", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: next }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setNotice({ tone: "error", text: data.error ?? "Could not change the plan." });
    else {
      setPlan(next);
      setNotice({ tone: "ok", text: `Switched to ${plans.find((p) => p.id === next)?.name}. Limits and features updated immediately.` });
      router.refresh();
    }
    setBusy(null);
  }

  return (
    <div className="mx-auto w-full max-w-[1000px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <header>
        <p className="eyebrow">Workspace</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">Settings</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">Manage your workspace profile, plan, usage and team members. You are signed in as {user.name} ({user.email}).</p>
      </header>

      {notice && (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`mt-4 rounded-[8px] px-3.5 py-2.5 text-xs font-medium ${notice.tone === "error" ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}>
          {notice.text}
        </p>
      )}

      <section className="card mt-6 p-5">
        <h2 className="text-base font-semibold">Workspace profile</h2>
        <p className="mt-1 text-xs text-muted">Shown in the sidebar for everyone in this workspace.</p>
        <form onSubmit={saveName} className="mt-4 flex max-w-md flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="label" htmlFor="org-name">Workspace name</label>
            <input id="org-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={!isOwner} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={!isOwner || busy !== null || name.trim() === org.name}>
            {busy === "name" && <Loader2 size={15} className="animate-spin" />} Save name
          </button>
        </form>
        {!isOwner && <p className="mt-3 text-xs text-muted">Only the workspace owner can change workspace settings.</p>}
      </section>

      <section className="mt-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold">Plan and usage</h2>
            <p className="text-xs text-muted">
              {!isOwner
                ? "Only the workspace owner can change the plan."
                : planChangesLocked
                  ? "Plan changes are handled through billing."
                  : "Limits apply immediately when you change plans. Billing is simulated in this self-hosted workspace — no card is charged."}
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {plans.map((p) => {
            const current = p.id === plan;
            return (
              <div key={p.id} className={`card relative flex flex-col p-5 ${current ? "!border-accent shadow-md" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold">{p.name}</h3>
                  {current && <span className="badge badge-warning shrink-0">Current plan</span>}
                </div>
                <p className="mt-1 text-xs text-muted">{p.tagline}</p>
                <p className="mt-4 flex items-baseline gap-1">
                  <span className="tabular text-3xl font-semibold tracking-[-0.03em]">${p.price}</span>
                  <span className="text-xs text-muted">/ month</span>
                </p>
                <ul className="mt-4 flex-1 space-y-1.5">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-xs">
                      <Check size={13} className="mt-0.5 shrink-0 text-success" /> {f}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={`btn mt-5 w-full ${current ? "" : p.price > 0 ? "btn-primary" : ""}`}
                  disabled={current || busy !== null || !canChangePlan}
                  onClick={() => void changePlan(p.id)}
                >
                  {busy === `plan-${p.id}` && <Loader2 size={15} className="animate-spin" />}
                  {current ? "Active" : p.price > plans.find((x) => x.id === plan)!.price ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="card mt-4 grid gap-5 p-5 sm:grid-cols-3">
          <Meter label="Runs this month" used={usage.runs} limit={limits.runs} />
          <Meter label="Workflows" used={usage.workflows} limit={limits.workflows} />
          <Meter label="Connections" used={usage.credentials} limit={limits.credentials} />
        </div>
      </section>

      <section className="card mt-6 p-5">
        <h2 className="text-base font-semibold">AI provider</h2>
        {aiProvider ? (
          <p className="mt-2 flex items-start gap-2 text-sm text-muted">
            <Sparkles size={15} className="mt-0.5 shrink-0 text-accent" />
            <span>
              Connected via <strong className="font-semibold text-fg">{aiProvider}</strong>. The AI builder and AI Agent step call your provider directly from this server.
            </span>
          </p>
        ) : (
          <div className="mt-2 text-sm text-muted">
            <p>No model provider key is set, so the AI Agent step will report that it needs one. The AI workflow builder still works using the built-in rule-based planner.</p>
            <p className="mt-2 text-xs">To enable real model calls, add one of <code className="font-mono">OPENAI_API_KEY</code>, <code className="font-mono">ANTHROPIC_API_KEY</code>, <code className="font-mono">OPENROUTER_API_KEY</code> or <code className="font-mono">GEMINI_API_KEY</code> to the workspace environment and restart the server.</p>
          </div>
        )}
      </section>

      <section className="card mt-6 overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">Members</h2>
          <p className="text-xs text-muted">People with access to this workspace. Each member signs in with their own account.</p>
        </div>
        <ul className="divide-y divide-border/70">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 px-5 py-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
                {m.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.name} {m.userId === members[0]?.userId && m.email === user.email ? <span className="text-xs font-normal text-muted">(you)</span> : null}</p>
                <p className="truncate text-xs text-muted">{m.email}</p>
              </div>
              <span className="badge badge-neutral capitalize">{m.role}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
