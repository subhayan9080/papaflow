"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Copy,
  ExternalLink,
  Loader2,
  Minus,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { CATEGORY_LABELS, NODE_TYPES, credentialTypeDef, getNodeDef, type FieldDef, type NodeCategory } from "@/lib/node-catalog";
import { formatDuration, formatRelative, prettyJson, statusLabel, statusTone } from "@/lib/format";
import type { PlannerResult } from "@/lib/planner";
import type { Run, RunStep, RunWithSteps, Schedule, Workflow } from "@/lib/types";
import { NodeIcon, nodeTone } from "../node-icon";
import type { PfNode, PfNodeData } from "./flow-node";

export interface EditorCredential {
  id: string;
  name: string;
  type: string;
}

export interface EditorPlan {
  id: string;
  name: string;
  aiBuilder: boolean;
  schedules: boolean;
  approvals: boolean;
}

const CATEGORY_ORDER: NodeCategory[] = ["trigger", "core", "ai", "app"];

export function NodePalette({
  onAdd,
  onDragStart,
  plan,
}: {
  onAdd: (type: string) => void;
  onDragStart: (e: React.DragEvent, type: string) => void;
  plan: EditorPlan;
}) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATEGORY_ORDER.map((cat) => ({
      cat,
      items: NODE_TYPES.filter((n) => n.category === cat && (!q || n.label.toLowerCase().includes(q) || n.description.toLowerCase().includes(q) || n.type.toLowerCase().includes(q))),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border p-3">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input !min-h-9 pl-8 text-xs" placeholder="Search nodes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search nodes" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {groups.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted">No nodes match “{query}”.</p>}
        {groups.map(({ cat, items }) => (
          <div key={cat} className="mb-4">
            <p className="px-2 pb-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted">{CATEGORY_LABELS[cat]}</p>
            <ul className="space-y-0.5">
              {items.map((def) => {
                const locked = Boolean(def.minPlan === "pro" && !plan.aiBuilder && (def.type === "ai.agent" || def.type === "trigger.chat")) ||
                  (def.minPlan === "pro" && !plan.schedules && def.type === "trigger.schedule") ||
                  (def.minPlan === "pro" && !plan.approvals && def.type === "core.approval");
                const tone = nodeTone(def.category);
                return (
                  <li key={def.type}>
                    <button
                      type="button"
                      draggable={!locked}
                      onDragStart={(e) => onDragStart(e, def.type)}
                      onClick={() => onAdd(def.type)}
                      disabled={locked}
                      title={locked ? `${def.label} needs the Pro plan` : `${def.description} — click or drag onto the canvas`}
                      className="group flex w-full items-start gap-2.5 rounded-[7px] px-2 py-1.5 text-left transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px]" style={{ background: tone.bg, color: tone.fg }}>
                        <NodeIcon name={def.icon} size={13} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium leading-tight">
                          {def.label}
                          {locked && <span className="badge badge-warning !px-1 !py-0 !text-[0.5625rem]">Pro</span>}
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-[0.6875rem] text-muted">{def.description}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConfigPanel({
  node,
  credentials,
  onChange,
  onDelete,
  onClose,
}: {
  node: PfNode;
  credentials: EditorCredential[];
  onChange: (patch: Partial<PfNodeData>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const def = getNodeDef(node.data.nodeType);
  if (!def) return null;
  const tone = nodeTone(def.category);
  const config = node.data.config ?? {};

  function setField(key: string, value: unknown) {
    onChange({ config: { ...config, [key]: value } });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px]" style={{ background: tone.bg, color: tone.fg }}>
            <NodeIcon name={def.icon} size={16} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{def.label}</p>
            <p className="truncate text-[0.6875rem] text-muted">{def.description}</p>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-icon btn-sm shrink-0" onClick={onClose} aria-label="Close configure panel">
          <X size={15} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <label className="label" htmlFor="node-name">Step name</label>
          <input id="node-name" className="input" value={node.data.label} onChange={(e) => onChange({ label: e.target.value })} />
        </div>

        {def.fields.map((field) => (
          <FieldControl key={field.key} field={field} value={config[field.key]} onChange={(v) => setField(field.key, v)} credentials={credentials} />
        ))}

        {def.type === "core.http" && (
          <p className="rounded-[6px] bg-surface-2 px-2.5 py-2 text-[0.6875rem] leading-relaxed text-muted">
            Use templates like <code className="font-mono">{"{{ $json.field }}"}</code> in the URL, headers and body. Downstream steps receive the parsed JSON response.
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border px-4 py-3">
        <span className="font-mono text-[0.625rem] text-muted">{def.type}</span>
        <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>
          <Trash2 size={13} /> Delete step
        </button>
      </div>
    </div>
  );
}

function FieldControl({
  field,
  value,
  onChange,
  credentials,
}: {
  field: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
  credentials: EditorCredential[];
}) {
  const id = `field-${field.key}`;
  if (field.type === "credential") {
    const options = credentials.filter((c) => c.type === field.credentialType);
    const def = field.credentialType ? credentialTypeDef(field.credentialType) : undefined;
    return (
      <div>
        <label className="label" htmlFor={id}>{field.label}</label>
        <select id={id} className="select" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
          <option value="">{options.length ? "Choose a connection…" : `No ${def?.label ?? ""} connection yet`}</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {field.help && <p className="mt-1 text-[0.6875rem] text-muted">{field.help}</p>}
        <p className="mt-1.5 text-[0.6875rem] text-muted">
          Secrets are encrypted at rest.{" "}
          <Link href="/connections" className="font-semibold text-accent hover:underline">Manage connections</Link>
        </p>
      </div>
    );
  }
  if (field.type === "select") {
    return (
      <div>
        <label className="label" htmlFor={id}>{field.label}</label>
        <select id={id} className="select" value={String(value ?? field.defaultValue ?? field.options?.[0]?.value ?? "")} onChange={(e) => onChange(e.target.value)}>
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {field.help && <p className="mt-1 text-[0.6875rem] text-muted">{field.help}</p>}
      </div>
    );
  }
  if (field.type === "textarea" || field.type === "json" || field.type === "code") {
    const rows = field.type === "code" ? 11 : field.type === "json" ? 5 : 3;
    return (
      <div>
        <label className="label" htmlFor={id}>{field.label}</label>
        <textarea
          id={id}
          className={`textarea ${field.type === "textarea" ? "prose" : ""}`}
          rows={rows}
          spellCheck={false}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
        />
        {field.help && <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted">{field.help}</p>}
      </div>
    );
  }
  if (field.type === "number") {
    return (
      <div>
        <label className="label" htmlFor={id}>{field.label}</label>
        <input id={id} className="input tabular" type="number" min={1} max={60} value={Number(value ?? field.defaultValue ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />
        {field.help && <p className="mt-1 text-[0.6875rem] text-muted">{field.help}</p>}
      </div>
    );
  }
  return (
    <div>
      <label className="label" htmlFor={id}>{field.label}</label>
      <input
        id={id}
        className={`input ${field.type === "text" && /url|channel|repo|id|database|cron|header/i.test(field.key) ? "mono" : ""}`}
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder}
      />
      {field.help && <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted">{field.help}</p>}
    </div>
  );
}

const STEP_ICON: Record<string, React.ReactNode> = {
  running: <Loader2 size={14} className="animate-spin text-accent" />,
  success: <CheckCircle2 size={14} className="text-success" />,
  error: <CircleAlert size={14} className="text-danger" />,
  waiting: <Clock3 size={14} className="text-warning" />,
  skipped: <Minus size={14} className="text-muted" />,
};

export function RunPanel({
  workflow,
  run,
  runs,
  schedules,
  origin,
  busy,
  onApprove,
  onSelectRun,
}: {
  workflow: Workflow;
  run: RunWithSteps | null;
  runs: Run[];
  schedules: Schedule[];
  origin: string;
  busy: string | null;
  onApprove: (nodeId: string, approved: boolean) => void;
  onSelectRun: (runId: string) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // clipboard unavailable
    }
  }

  const triggerNodes = workflow.graph.nodes.filter((n) => n.type.startsWith("trigger."));
  const waitingStep = run?.steps.find((s) => s.status === "waiting");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <section className="border-b border-border p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Trigger endpoints</h3>
          {triggerNodes.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Add a trigger node to start this workflow from outside the editor.</p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {triggerNodes.map((n) => {
                const kind = n.type.split(".")[1];
                const sched = schedules.find((s) => s.nodeId === n.id);
                return (
                  <li key={n.id} className="rounded-[8px] border border-border bg-surface-2/50 p-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <NodeIcon name={getNodeDef(n.type)?.icon ?? "Circle"} size={13} />
                      <span className="truncate">{n.name}</span>
                      <span className="badge badge-neutral !px-1.5 !py-0 !text-[0.5625rem] uppercase">{kind}</span>
                    </div>
                    {kind === "manual" && <p className="mt-1.5 text-[0.6875rem] text-muted">Runs from the Run button using the sample payload in its settings.</p>}
                    {kind === "webhook" && workflow.status === "published" && workflow.webhookId && (
                      <div className="mt-2">
                        <p className="text-[0.6875rem] text-muted">POST to this URL with JSON:</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <code className="min-w-0 flex-1 truncate rounded-[5px] border border-border bg-surface px-2 py-1 font-mono text-[0.625rem]">{`${origin}/api/hooks/${workflow.webhookId}`}</code>
                          <button type="button" className="btn btn-sm btn-icon !min-h-7 !w-7" onClick={() => copy(`${origin}/api/hooks/${workflow.webhookId}`, n.id)} aria-label="Copy webhook URL">
                            {copied === n.id ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                          </button>
                        </div>
                      </div>
                    )}
                    {kind === "webhook" && workflow.status !== "published" && <p className="mt-1.5 text-[0.6875rem] text-warning">Publish the workflow to activate its webhook URL.</p>}
                    {kind === "form" && workflow.status === "published" && workflow.webhookId && (
                      <a href={`/forms/${workflow.webhookId}/${n.id}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                        Open hosted form <ExternalLink size={12} />
                      </a>
                    )}
                    {kind === "form" && workflow.status !== "published" && <p className="mt-1.5 text-[0.6875rem] text-warning">Publish the workflow to open its hosted form page.</p>}
                    {kind === "chat" && workflow.status === "published" && workflow.webhookId && (
                      <a href={`/chat/${workflow.webhookId}/${n.id}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                        Open chat page <ExternalLink size={12} />
                      </a>
                    )}
                    {kind === "chat" && workflow.status !== "published" && <p className="mt-1.5 text-[0.6875rem] text-warning">Publish the workflow to open its chat page.</p>}
                    {kind === "schedule" && (
                      <p className="mt-1.5 text-[0.6875rem] text-muted" suppressHydrationWarning>
                        <code className="font-mono">{String(n.config.cron ?? "")}</code> ({String(n.config.timezone ?? "UTC")})
                        {sched ? ` · next run ${formatRelative(sched.nextRunAt).replace(" ago", "")}` : ""}
                        {workflow.status !== "published" ? " · publish to activate" : ""}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="border-b border-border p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Latest run</h3>
            {run && (
              <Link href={`/runs/${run.id}`} className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-accent hover:underline">
                Full log <ArrowRight size={11} />
              </Link>
            )}
          </div>
          {!run ? (
            <p className="mt-2 text-xs text-muted">No run in this session yet. Press <span className="kbd">Run</span> in the header to execute the saved workflow and watch each node light up.</p>
          ) : (
            <div className="mt-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`badge badge-${statusTone(run.status)}`}>{statusLabel(run.status)}</span>
                <span className="tabular text-muted">{formatDuration(run.finishedAt ? run.finishedAt - run.startedAt : null)}</span>
                <span className="text-muted" suppressHydrationWarning>· {formatRelative(run.startedAt)}</span>
              </div>
              {run.error && <p className="mt-2 rounded-[6px] bg-danger-soft px-2.5 py-2 text-xs font-medium text-danger">{run.error}</p>}
              {waitingStep && (
                <div className="mt-3 rounded-[8px] border border-[color:var(--warning)]/40 bg-warning-soft p-3">
                  <p className="text-xs font-semibold text-fg">{waitingStep.nodeName} needs a decision</p>
                  <p className="mt-1 text-xs text-muted">
                    {String((waitingStep.output as Record<string, unknown> | null)?.message ?? "Approve this run to continue.")}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" className="btn btn-primary btn-sm flex-1" onClick={() => onApprove(waitingStep.nodeId, true)} disabled={busy !== null}>
                      {busy === "approve" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Approve
                    </button>
                    <button type="button" className="btn btn-danger btn-sm flex-1" onClick={() => onApprove(waitingStep.nodeId, false)} disabled={busy !== null}>
                      {busy === "approve" ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />} Reject
                    </button>
                  </div>
                </div>
              )}
              <ol className="mt-3 space-y-1.5">
                {run.steps.map((step) => (
                  <StepRow key={step.nodeId} step={step} expanded={expanded === step.nodeId} onToggle={() => setExpanded(expanded === step.nodeId ? null : step.nodeId)} />
                ))}
              </ol>
            </div>
          )}
        </section>

        <section className="p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Run history</h3>
          {runs.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Runs for this workflow will appear here.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {runs.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onSelectRun(r.id)}
                    className={`flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface-2 ${run?.id === r.id ? "bg-surface-2" : ""}`}
                  >
                    <span className={`badge badge-${statusTone(r.status)}`}>{statusLabel(r.status)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted capitalize">{r.trigger}</span>
                    <span className="tabular shrink-0 text-muted" suppressHydrationWarning>{formatRelative(r.startedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function StepRow({ step, expanded, onToggle }: { step: RunStep; expanded: boolean; onToggle: () => void }) {
  const duration = step.finishedAt ? step.finishedAt - step.startedAt : null;
  return (
    <li className="rounded-[8px] border border-border bg-surface">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-2 px-2.5 py-2 text-left">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">{STEP_ICON[step.status] ?? <Minus size={14} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold leading-tight">{step.nodeName}</span>
          <span className="block text-[0.625rem] text-muted">
            {step.status}
            {step.branch ? ` → ${step.branch}` : ""}
            {step.attempt > 1 ? ` · attempt ${step.attempt}` : ""}
          </span>
        </span>
        <span className="tabular shrink-0 text-[0.625rem] text-muted">{formatDuration(duration)}</span>
      </button>
      {expanded && (
        <div className="space-y-2 border-t border-border px-2.5 py-2.5 font-mono text-[0.625rem] leading-relaxed">
          {step.error && <pre className="whitespace-pre-wrap rounded-[5px] bg-danger-soft p-2 text-danger">{step.error}</pre>}
          {step.input !== null && step.input !== undefined && (
            <div>
              <p className="mb-1 font-sans text-[0.625rem] font-semibold uppercase tracking-wider text-muted">Input</p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-[5px] bg-surface-2 p-2">{prettyJson(step.input)}</pre>
            </div>
          )}
          {step.output !== null && step.output !== undefined && (
            <div>
              <p className="mb-1 font-sans text-[0.625rem] font-semibold uppercase tracking-wider text-muted">Output</p>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[5px] bg-surface-2 p-2">{prettyJson(step.output)}</pre>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function AiPanel({
  plan,
  disabled,
  onApply,
}: {
  plan: EditorPlan;
  disabled?: boolean;
  onApply: (result: PlannerResult) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; content: string; result?: PlannerResult }[]>([]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setError("");
    const text = prompt.trim();
    setMessages((m) => [...m, { role: "user", content: text }]);
    setPrompt("");
    setBusy(true);
    try {
      const res = await fetch("/api/ai/build", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: text }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "The builder could not answer.");
        setBusy(false);
        return;
      }
      const result = data as PlannerResult & { provider?: string | null };
      setMessages((m) => [...m, { role: "assistant", content: result.reply, result }]);
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <div className="rounded-[8px] border border-border bg-surface-2/60 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <Sparkles size={13} className="text-accent" /> Describe an automation
          </p>
          <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted">
            {plan.aiBuilder
              ? "The builder turns plain English into a connected graph. Applying replaces the current canvas, and nothing is saved until you press Save."
              : `The AI builder is included on Pro and Scale. You are on ${plan.name}.`}
          </p>
        </div>

        {messages.length === 0 && (
          <div className="space-y-1.5">
            {[
              "When a demo form is submitted, score the budget and alert #sales on Slack if it is more than 5000.",
              "Every weekday at 9, summarise open tickets with AI and post the digest to #support on Slack.",
              "Take a webhook, approve it before creating a GitHub issue.",
            ].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPrompt(s)}
                className="block w-full rounded-[7px] border border-dashed border-border px-2.5 py-2 text-left text-xs text-muted transition-colors hover:border-accent hover:text-fg"
              >
                “{s}”
              </button>
            ))}
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-6 rounded-[10px] rounded-br-[3px] bg-accent px-3 py-2 text-xs text-accent-fg" : ""}>
            {m.role === "user" ? (
              m.content
            ) : (
              <div className="rounded-[10px] rounded-bl-[3px] border border-border bg-surface px-3 py-2.5">
                <p className="text-xs leading-relaxed">{m.content}</p>
                {m.result && (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {m.result.graph.nodes.map((n) => (
                        <span key={n.id} className="badge badge-neutral">{n.name}</span>
                      ))}
                    </div>
                    <button type="button" className="btn btn-primary btn-sm mt-3 w-full" onClick={() => onApply(m.result!)} disabled={disabled}>
                      Apply to canvas <ArrowRight size={13} />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 rounded-[10px] border border-border bg-surface px-3 py-2.5 text-xs text-muted">
            <Loader2 size={13} className="animate-spin" /> Building your workflow…
          </div>
        )}
        {error && <p role="alert" className="rounded-[6px] bg-danger-soft px-2.5 py-2 text-xs font-medium text-danger">{error}</p>}
      </div>
      <form onSubmit={submit} className="border-t border-border p-3">
        <label className="sr-only" htmlFor="builder-prompt">Describe the workflow</label>
        <div className="flex items-end gap-2">
          <textarea
            id="builder-prompt"
            className="textarea prose !min-h-[2.5rem] flex-1 !py-2"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the workflow…"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit(e as unknown as React.FormEvent);
              }
            }}
          />
          <button type="submit" className="btn btn-primary btn-icon shrink-0" disabled={busy || !prompt.trim()} aria-label="Generate workflow">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>
      </form>
    </div>
  );
}

export { Plus };
