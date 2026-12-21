import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ArrowUpRight, CheckCircle2, Clock3, Plus, Sparkles, TriangleAlert, Workflow as WorkflowIcon } from "lucide-react";
import { getPlan } from "@/lib/plans";
import { listRuns, listWorkflows, runStats, usageThisMonth } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { formatDuration, formatRelative, runDuration, statusLabel, statusTone } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const org = session.org;
  const plan = getPlan(org.plan);
  const stats = runStats(org.id);
  const workflows = listWorkflows(org.id);
  const runs = listRuns(org.id, { limit: 8 });
  const usage = usageThisMonth(org.id);
  const waiting = runs.filter((r) => r.status === "waiting");
  const active = workflows.filter((w) => w.status === "published");
  const firstName = session.user.name.split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">{greeting}, {firstName}</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            {org.name} is on the <strong className="font-semibold text-fg">{plan.name}</strong> plan with{" "}
            {usage.toLocaleString()} of {plan.runLimit.toLocaleString()} runs used this month.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/templates" className="btn">
            <Sparkles size={15} /> Browse templates
          </Link>
          <Link href="/workflows?new=1" className="btn btn-primary">
            <Plus size={16} /> New workflow
          </Link>
        </div>
      </header>

      {waiting.length > 0 && (
        <div className="mt-6 flex flex-col gap-3 rounded-[10px] border border-[color:var(--warning)]/35 bg-warning-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Clock3 size={18} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="text-sm font-semibold text-fg">
                {waiting.length} {waiting.length === 1 ? "run is" : "runs are"} waiting for an approval
              </p>
              <p className="text-xs text-muted">The run is checkpointed and resumes exactly where it paused once a teammate decides.</p>
            </div>
          </div>
          <Link href="/runs?status=waiting" className="btn btn-sm bg-surface">
            Review approvals <ArrowRight size={14} />
          </Link>
        </div>
      )}

      <section className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-border bg-border lg:grid-cols-4" aria-label="Key metrics">
        <Stat label="Runs · last 30 days" value={stats.total.toLocaleString()} hint={`${usage.toLocaleString()} this month`} />
        <Stat label="Success rate" value={`${stats.successRate}%`} hint={stats.error ? `${stats.error} failed runs` : "No failures recorded"} tone={stats.error ? "warn" : "ok"} />
        <Stat label="Active workflows" value={`${active.length} / ${workflows.length}`} hint={`${workflows.length} total in workspace`} />
        <Stat label="Avg run time" value={formatDuration(stats.avgDurationMs)} hint="Completed runs, last 30 days" />
      </section>

      <div className="mt-7 grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <section className="card min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">Recent runs</h2>
              <p className="text-xs text-muted">Every execution is recorded with its step-by-step log.</p>
            </div>
            <Link href="/runs" className="btn btn-ghost btn-sm">View all <ArrowUpRight size={14} /></Link>
          </div>
          {runs.length === 0 ? (
            <EmptyRuns />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-[0.6875rem] uppercase tracking-wider text-muted">
                    <th className="px-5 py-2.5 font-semibold">Workflow</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="hidden px-3 py-2.5 font-semibold sm:table-cell">Trigger</th>
                    <th className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">Duration</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Started</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id} className="border-t border-border/70 transition-colors hover:bg-surface-2/60">
                      <td className="w-full max-w-0 px-5 py-3">
                        <Link href={`/runs/${run.id}`} className="block truncate font-medium hover:text-accent">{run.workflowName}</Link>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`badge badge-${statusTone(run.status)}`}>{statusLabel(run.status)}</span>
                      </td>
                      <td className="hidden px-3 py-3 text-xs capitalize text-muted sm:table-cell">{run.trigger}</td>
                      <td className="tabular hidden px-3 py-3 text-right text-xs text-muted sm:table-cell">{formatDuration(runDuration(run))}</td>
                      <td className="tabular whitespace-nowrap px-5 py-3 text-right text-xs text-muted" suppressHydrationWarning>{formatRelative(run.startedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="min-w-0 space-y-6">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">Your workflows</h2>
                <p className="text-xs text-muted">Open the canvas to edit, run or publish.</p>
              </div>
              <Link href="/workflows" className="btn btn-ghost btn-sm">All <ArrowUpRight size={14} /></Link>
            </div>
            {workflows.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <WorkflowIcon size={22} className="mx-auto text-muted" />
                <p className="mt-2 text-sm font-medium">No workflows yet</p>
                <p className="mx-auto mt-1 max-w-[240px] text-xs text-muted">Start blank or pick a template to see a published run in under a minute.</p>
                <Link href="/templates" className="btn btn-primary btn-sm mt-4">Pick a template</Link>
              </div>
            ) : (
              <ul className="divide-y divide-border/70">
                {workflows.slice(0, 5).map((wf) => (
                  <li key={wf.id}>
                    <Link href={`/workflows/${wf.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2/60">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${wf.status === "published" ? "bg-success" : "bg-border-strong"}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{wf.name}</span>
                        <span className="block text-xs text-muted">{wf.graph.nodes.length} nodes · v{wf.version}</span>
                      </span>
                      <span className={`badge badge-${statusTone(wf.status)}`}>{statusLabel(wf.status)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-[12px] border border-border bg-[#17191c] p-5 text-[#f3f1ea]">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[#f59e0b]">Automation tip</p>
            <p className="mt-2 text-sm leading-relaxed text-[#d9d6cc]">
              Describe the workflow in plain English in the AI builder, then fine-tune each step on the canvas. It works even without an AI key using the built-in planner.
            </p>
            <Link href="/workflows?new=1&builder=1" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#fbbf24] hover:underline">
              Open the builder <ArrowRight size={15} />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "ok" | "warn" }) {
  return (
    <div className="bg-surface px-5 py-4">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className="tabular mt-1.5 text-[1.75rem] font-semibold leading-none tracking-[-0.02em]">{value}</p>
      <p className={`mt-2 flex items-center gap-1 text-xs ${tone === "warn" ? "text-warning" : tone === "ok" ? "text-success" : "text-muted"}`}>
        {tone === "ok" && <CheckCircle2 size={13} />}
        {tone === "warn" && <TriangleAlert size={13} />}
        {hint}
      </p>
    </div>
  );
}

function EmptyRuns() {
  return (
    <div className="px-6 py-10 text-center">
      <p className="text-sm font-medium">No runs yet</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-muted">Open a workflow and press Run to see each step light up here with its input, output and timing.</p>
      <Link href="/workflows" className="btn btn-primary btn-sm mt-4">Go to workflows</Link>
    </div>
  );
}
