"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { BrandMark } from "./brand";

export interface PublicFormField {
  key: string;
  label: string;
  type: string;
}

export function PublicForm({
  workflowId,
  nodeId,
  title,
  description,
  fields,
}: {
  workflowId: string;
  nodeId: string;
  title: string;
  description: string;
  fields: PublicFormField[];
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ runId: string; status: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    for (const f of fields) {
      const v = (values[f.key] ?? "").trim();
      if (!v) return setError(`${f.label} is required.`);
      if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setError(`${f.label} must be a valid email address.`);
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/forms/${workflowId}/${nodeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not submit the form. Try again.");
        setBusy(false);
        return;
      }
      setDone({ runId: data.runId, status: data.status });
      setBusy(false);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-10 sm:py-16">
      <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
        <BrandMark size={22} /> PapaFlow form
      </div>
      <div className="card mt-5 w-full max-w-[520px] p-6 shadow-md sm:p-8">
        {done ? (
          <div className="text-center" role="status">
            <CheckCircle2 size={36} className="mx-auto text-success" />
            <h1 className="mt-4 text-2xl font-semibold tracking-[-0.02em]">Thanks — you&apos;re in.</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              Your response was received and the team&apos;s workflow has started. {done.status === "waiting" ? "It is now waiting for a teammate to approve." : ""}
            </p>
            <p className="mt-3 font-mono text-[0.6875rem] text-muted">Reference: {done.runId}</p>
            <button
              type="button"
              className="btn mt-6"
              onClick={() => {
                setDone(null);
                setValues({});
              }}
            >
              Submit another response
            </button>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-[-0.025em]">{title}</h1>
            {description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}
            <form onSubmit={submit} noValidate className="mt-6 space-y-4">
              {fields.map((f) => (
                <div key={f.key}>
                  <label className="label" htmlFor={`f-${f.key}`}>{f.label}</label>
                  {f.type === "textarea" ? (
                    <textarea
                      id={`f-${f.key}`}
                      className="textarea prose !min-h-[6rem]"
                      value={values[f.key] ?? ""}
                      onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                      required
                    />
                  ) : (
                    <input
                      id={`f-${f.key}`}
                      className="input"
                      type={f.type === "email" ? "email" : f.type === "number" ? "number" : "text"}
                      value={values[f.key] ?? ""}
                      onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                      required
                    />
                  )}
                </div>
              ))}
              {fields.length === 0 && <p className="text-sm text-muted">This form has no fields configured yet.</p>}
              {error && <p role="alert" className="rounded-[6px] bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}
              <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy || fields.length === 0}>
                {busy && <Loader2 size={16} className="animate-spin" />} Submit
              </button>
              <p className="text-center text-[0.6875rem] text-muted">Your answers go straight to the team&apos;s workflow. No account needed.</p>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
