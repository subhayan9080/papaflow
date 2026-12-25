import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  CircleX,
  Clock3,
  History,
  LayoutTemplate,
  LoaderCircle,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { getCurrentSession } from "@/lib/session";
import { listRuns, listWorkflows, runStats } from "@/lib/db";
import { formatDuration, formatRelative, runDuration, statusLabel, statusTone } from "@/lib/format";
import type { Run } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard · PapaFlow",
  description: "The last 30 days of runs, success rate, active workflows and recent activity in your PapaFlow workspace.",
};

const TRIGGER_LABELS: Record<string, string> = {
  manual: "Manual",
  webhook: "Webhook",
  schedule: "Schedule",
  form: "Form",
  chat: "Chat",
};

function RunStatusIcon({ status }: { status: Run["status"] }) {
  const size = 16;
  if (status === "success") return <CheckCircle2 size={size} aria-hidden="true" />;
  if (status === "error") return <CircleX size={size} aria-hidden="true" />;
  if (status === "waiting") return <Clock3 size={size} aria-hidden="true" />;
  if (status === "running") return <LoaderCircle size={size} className="animate-spin" aria-hidden="true" />;
  return <Ban size={size} aria-hidden="true" />;
}

export default async function DashboardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");

  const org = session.org;
  const stats = runStats(org.id);
  const recentRuns = listRuns(org.id, { limit: 6 });
  const workflows = listWorkflows(org.id);
  const activeWorkflows = workflows.filter((w) => w.status === "published").length;
  const recentWorkflows = workflows.slice(0, 6);

  return (
    <div className="db-wrap">
      <header className="db-head">
        <div>
          <h1 className="db-title">Dashboard</h1>
          <p className="db-sub">
            The last 30 days across {org.name}: runs, reliability and what is ready to run.
          </p>
        </div>
        <div className="db-head-actions">
          <Link href="/home" className="btn btn-sm">
            Build with AI
          </Link>
        </div>
      </header>

      <dl className="db-stats" aria-label="Workspace stats for the last 30 days">
        <div className="db-stat">
          <dt className="db-stat-label">Runs, last 30 days</dt>
          <dd className="db-stat-value">{stats.total.toLocaleString()}</dd>
          <dd className="db-stat-hint">
            {stats.total === 0
              ? "No runs in this window yet"
              : `${stats.success} succeeded · ${stats.error} failed${stats.waiting ? ` · ${stats.waiting} waiting` : ""}`}
          </dd>
        </div>
        <div className="db-stat">
          <dt className="db-stat-label">Success rate</dt>
          <dd className="db-stat-value">{stats.successRate}%</dd>
          <dd className="db-stat-hint">
            {stats.total === 0
              ? "Shown once runs complete"
              : stats.error === 0
                ? "No failed runs"
                : `${stats.error} failed run${stats.error === 1 ? "" : "s"}`}
          </dd>
        </div>
        <div className="db-stat">
          <dt className="db-stat-label">Active workflows</dt>
          <dd className="db-stat-value">
            {activeWorkflows} <span className="text-muted">/ {workflows.length}</span>
          </dd>
          <dd className="db-stat-hint">
            {workflows.length === 0
              ? "Published workflows appear here"
              : `${activeWorkflows} published · ${workflows.length - activeWorkflows} draft`}
          </dd>
        </div>
        <div className="db-stat">
          <dt className="db-stat-label">Average run time</dt>
          <dd className="db-stat-value">{formatDuration(stats.avgDurationMs)}</dd>
          <dd className="db-stat-hint">
            {stats.total === 0 ? "No completed runs yet" : "Across completed runs in the last 30 days"}
          </dd>
        </div>
      </dl>

      <div className="db-grid">
        <section className="db-card" aria-labelledby="db-recent-runs">
          <div className="db-card-head">
            <h2 id="db-recent-runs" className="db-card-title">Recent runs</h2>
            {recentRuns.length > 0 && (
              <Link href="/runs" className="db-card-link">
                View all
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            )}
          </div>

          {recentRuns.length === 0 ? (
            <div className="db-empty">
              <span className="db-empty-icon" aria-hidden="true">
                <History size={18} />
              </span>
              <p className="db-empty-title">No runs yet</p>
              <p className="db-empty-text">Run a workflow to see it here.</p>
              <Link href="/workflows" className="db-empty-link">
                Go to workflows
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ul className="db-list">
              {recentRuns.map((run) => {
                const duration = runDuration(run);
                return (
                  <li key={run.id}>
                    <Link href={`/runs/${run.id}`} className="db-run">
                      <span className={`db-run-icon is-${run.status}`} aria-hidden="true">
                        <RunStatusIcon status={run.status} />
                      </span>
                      <span className="db-run-main">
                        <span className="db-run-name">{run.workflowName}</span>
                        <span className="db-run-meta">
                          <span className={`badge badge-${statusTone(run.status)}`}>{statusLabel(run.status)}</span>
                          <span>{TRIGGER_LABELS[run.trigger] ?? run.trigger}</span>
                          {duration !== null && <span>· {formatDuration(duration)}</span>}
                        </span>
                      </span>
                      <span className="db-run-time">{formatRelative(run.startedAt)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="db-card" aria-labelledby="db-workflows">
          <div className="db-card-head">
            <h2 id="db-workflows" className="db-card-title">Your workflows</h2>
            {recentWorkflows.length > 0 && (
              <Link href="/workflows" className="db-card-link">
                View all
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            )}
          </div>

          {recentWorkflows.length === 0 ? (
            <div className="db-empty">
              <span className="db-empty-icon" aria-hidden="true">
                <LayoutTemplate size={18} />
              </span>
              <p className="db-empty-title">No workflows yet</p>
              <p className="db-empty-text">A template is the quickest start.</p>
              <Link href="/templates" className="db-empty-link">
                Pick a template
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ul className="db-list">
              {recentWorkflows.map((wf) => {
                const nodeCount = wf.graph.nodes.length;
                return (
                  <li key={wf.id}>
                    <Link href={`/workflows/${wf.id}`} className="db-wf">
                      <span className="db-wf-icon" aria-hidden="true">
                        <WorkflowIcon size={16} />
                      </span>
                      <span className="db-wf-main">
                        <span className="db-wf-name">{wf.name}</span>
                        <span className="db-wf-meta">
                          {nodeCount} node{nodeCount === 1 ? "" : "s"} · Updated {formatRelative(wf.updatedAt)}
                        </span>
                      </span>
                      <span className={`badge badge-${statusTone(wf.status)}`}>{statusLabel(wf.status)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
