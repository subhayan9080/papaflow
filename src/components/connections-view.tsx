"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, KeyRound, Loader2, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { CREDENTIAL_TYPES, credentialTypeDef } from "@/lib/node-catalog";
import { formatRelative } from "@/lib/format";

interface Cred {
  id: string;
  name: string;
  type: string;
  createdAt: number;
}

export function ConnectionsView({ initialCredentials, used, limit, planName }: { initialCredentials: Cred[]; used: number; limit: number; planName: string }) {
  const router = useRouter();
  const [creds, setCreds] = useState<Cred[]>(initialCredentials);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [type, setType] = useState<string>("slack");
  const [name, setName] = useState("");
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Cred | null>(null);

  const def = credentialTypeDef(type);
  const atLimit = creds.length >= limit;

  function openDialog() {
    setError("");
    setName("");
    setSecrets({});
    setDialogOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) return setError("Give this connection a name your team will recognise.");
    for (const f of def?.fields ?? []) {
      if (!String(secrets[f.key] ?? "").trim()) return setError(`${f.label} is required.`);
    }
    setBusy("create");
    const res = await fetch("/api/credentials", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim(), type, secrets }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Could not save the connection.");
      setBusy(null);
      return;
    }
    setCreds((prev) => [data.credential, ...prev]);
    setDialogOpen(false);
    setBusy(null);
    router.refresh();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy("delete");
    const res = await fetch(`/api/credentials/${deleteTarget.id}`, { method: "DELETE" });
    if (res.ok) {
      setCreds((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      router.refresh();
    }
    setBusy(null);
    setDeleteTarget(null);
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] px-5 pb-16 pt-5 sm:px-8 lg:pt-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Credentials</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.03em]">Connections</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Store the API keys your workflow steps use. Secrets are encrypted with AES-256-GCM before they touch the database and are never shown again after saving. {used} of {limit} used on {planName}.
          </p>
        </div>
        <button type="button" className="btn btn-primary self-start sm:self-auto" onClick={openDialog} disabled={atLimit}>
          <Plus size={16} /> Add connection
        </button>
      </header>

      {atLimit && (
        <p className="mt-4 rounded-[8px] border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
          You have reached the {planName} plan limit of {limit} connections. Delete one or upgrade in Settings.
        </p>
      )}

      {creds.length === 0 ? (
        <div className="card mt-6 px-6 py-12 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent"><KeyRound size={20} /></span>
          <h2 className="mt-3 text-lg font-semibold">No connections yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
            Add a Slack bot token, a Notion integration or any of the other supported services. Once saved, the connection appears in the matching node settings on the canvas.
          </p>
          <button type="button" className="btn btn-primary mt-5" onClick={openDialog}><Plus size={15} /> Add your first connection</button>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {creds.map((c) => {
            const td = credentialTypeDef(c.type);
            return (
              <li key={c.id} className="card flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-surface-2 text-muted"><KeyRound size={17} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{c.name}</p>
                  <p className="text-xs text-muted" suppressHydrationWarning>{td?.label ?? c.type} · added {formatRelative(c.createdAt)} · <span className="font-mono">••••••••</span></p>
                </div>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setDeleteTarget(c)} aria-label={`Delete ${c.name}`} title="Delete connection">
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-[10px] border border-border bg-surface p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck size={16} className="text-success" /> How secrets are handled</h2>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Values are sealed on the server with AES-256-GCM using a key stored outside the database. Only the workflow runner decrypts them at execution time and sends them to the service they belong to.
          </p>
        </div>
        <div className="rounded-[10px] border border-border bg-surface p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><ExternalLink size={16} className="text-accent" /> Using a connection</h2>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Select the connection in a connector node&apos;s settings, then test from the editor. Need another service? Use the HTTP request node with any API. <Link href="/templates" className="font-semibold text-accent hover:underline">Browse templates</Link>
          </p>
        </div>
      </div>

      {dialogOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Add connection">
          <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close dialog" onClick={() => busy === null && setDialogOpen(false)} />
          <div className="relative max-h-[92dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[16px] border border-border bg-surface p-5 shadow-md sm:rounded-[16px] sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Add a connection</h2>
              <button type="button" className="btn btn-ghost btn-icon -mr-1" onClick={() => setDialogOpen(false)} aria-label="Close" disabled={busy !== null}><X size={17} /></button>
            </div>

            <form onSubmit={submit} className="mt-5 space-y-4">
              <div>
                <span className="label">Service</span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Service">
                  {CREDENTIAL_TYPES.map((t) => (
                    <button
                      key={t.type}
                      type="button"
                      role="radio"
                      aria-checked={type === t.type}
                      onClick={() => { setType(t.type); setSecrets({}); }}
                      className={`min-h-10 rounded-[7px] border px-2 text-xs font-semibold transition-colors ${type === t.type ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-muted hover:text-fg"}`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="label" htmlFor="cred-name">Connection name</label>
                <input id="cred-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={def ? `e.g. ${def.label} production` : "Production"} maxLength={60} />
              </div>

              {def?.fields.map((f) => (
                <div key={f.key}>
                  <label className="label" htmlFor={`secret-${f.key}`}>{f.label}</label>
                  <input
                    id={`secret-${f.key}`}
                    className="input mono"
                    type={f.secret ? "password" : "text"}
                    autoComplete="off"
                    spellCheck={false}
                    value={secrets[f.key] ?? ""}
                    onChange={(e) => setSecrets((s) => ({ ...s, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                  />
                  {f.help && <p className="mt-1 text-[0.6875rem] text-muted">{f.help}</p>}
                </div>
              ))}

              {def && (
                <p className="text-xs text-muted">
                  Where to find this:{" "}
                  <a href={def.docsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                    {def.label} docs <ExternalLink size={11} />
                  </a>
                </p>
              )}

              {error && <p role="alert" className="rounded-[6px] bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" className="btn" onClick={() => setDialogOpen(false)} disabled={busy !== null}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                  {busy === "create" && <Loader2 size={15} className="animate-spin" />} Save connection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5" role="dialog" aria-modal="true" aria-label="Delete connection">
          <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close dialog" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-[400px] rounded-[14px] border border-border bg-surface p-5 shadow-md">
            <h3 className="text-base font-semibold">Delete “{deleteTarget.name}”?</h3>
            <p className="mt-1.5 text-sm text-muted">Workflow steps that use this connection will fail until you choose a new one.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setDeleteTarget(null)} disabled={busy !== null}>Keep it</button>
              <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={busy !== null}>
                {busy === "delete" && <Loader2 size={15} className="animate-spin" />} Delete connection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
