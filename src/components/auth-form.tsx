"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { BrandMark } from "./brand";
import { storeSessionToken } from "./session-sync";

const PIPELINE = [
  { label: "Form submitted", meta: "trigger · hosted form", tone: "accent" },
  { label: "Score lead", meta: "code · 12 ms", tone: "success" },
  { label: "Hot lead?", meta: "if score > 50 → true", tone: "success" },
  { label: "Alert #sales-leads", meta: "slack · waiting", tone: "muted" },
];

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [orgName, setOrgName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);

  const isSignUp = mode === "sign-up";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (isSignUp) {
      if (name.trim().length < 2) return setError("Enter your full name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid work email.");
      if (password.length < 8) return setError("Password must be at least 8 characters.");
      if (orgName.trim().length < 2) return setError("Enter your company or team name.");
    } else {
      if (!email.trim() || !password) return setError("Enter your email and password.");
    }
    setBusy("form");
    try {
      const res = await fetch(isSignUp ? "/api/auth/sign-up" : "/api/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(isSignUp ? { name, email, password, orgName } : { email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Try again.");
        setBusy(null);
        return;
      }
      storeSessionToken(data.token);
      window.location.assign("/dashboard");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setBusy(null);
    }
  }

  async function demo() {
    setError("");
    setBusy("demo");
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "The demo workspace is unavailable.");
        setBusy(null);
        return;
      }
      storeSessionToken(data.token);
      window.location.assign("/dashboard");
    } catch {
      setError("Could not reach the server. Try again.");
      setBusy(null);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#141518] text-[#f3f1ea] lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{ backgroundImage: "radial-gradient(#f59e0b 1px, transparent 1px)", backgroundSize: "22px 22px" }}
        />
        <div className="relative flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <BrandMark size={30} />
          PapaFlow
        </div>
        <div className="relative max-w-lg">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-[#f59e0b]">Workflow automation for B2B teams</p>
          <h1 className="mt-4 text-[2.6rem] font-semibold leading-[1.08] tracking-[-0.03em]">
            Ship the automation. Skip the glue code.
          </h1>
          <p className="mt-4 max-w-md text-[0.95rem] leading-relaxed text-[#b9b7ae]">
            Build on a visual canvas or describe it to the AI builder. Run it with approvals, retries and live step logs — no servers to babysit.
          </p>
          <div className="mt-9 space-y-2.5" aria-hidden="true">
            {PIPELINE.map((step, i) => (
              <div
                key={step.label}
                className="flex items-center justify-between rounded-[10px] border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-sm"
                style={{ marginLeft: `${i * 14}px`, maxWidth: `${100 - i * 4}%` }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[0.6875rem] font-semibold"
                    style={{
                      background: step.tone === "accent" ? "#f59e0b" : step.tone === "success" ? "rgba(74,222,128,0.16)" : "rgba(255,255,255,0.08)",
                      color: step.tone === "accent" ? "#1a1206" : step.tone === "success" ? "#4ade80" : "#b9b7ae",
                    }}
                  >
                    {step.tone === "accent" ? i + 1 : <Check size={13} />}
                  </span>
                  <span className="text-sm font-medium">{step.label}</span>
                </div>
                <span className="font-mono text-[0.6875rem] text-[#8f8d85]">{step.meta}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="relative grid grid-cols-3 gap-6 border-t border-white/10 pt-6 text-sm">
          <div>
            <div className="text-xl font-semibold tracking-tight">20+</div>
            <div className="text-[#8f8d85]">triggers and connectors</div>
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight">Durable</div>
            <div className="text-[#8f8d85]">checkpointed runs</div>
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight">3 min</div>
            <div className="text-[#8f8d85]">from idea to live webhook</div>
          </div>
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2 text-base font-semibold lg:hidden">
            <BrandMark size={26} />
            PapaFlow
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">{isSignUp ? "Create your workspace" : "Welcome back"}</h2>
          <p className="mt-1.5 text-sm text-muted">
            {isSignUp ? "Start with the Starter plan. Upgrade when your automations prove their worth." : "Sign in to your team's automations, runs and connections."}
          </p>

          <form onSubmit={submit} noValidate className="mt-7 space-y-4">
            {isSignUp && (
              <div>
                <label className="label" htmlFor="name">Full name</label>
                <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Maya Chen" autoComplete="name" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">Work email</label>
              <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input
                id="password"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignUp ? "At least 8 characters" : "Your password"}
                autoComplete={isSignUp ? "new-password" : "current-password"}
              />
            </div>
            {isSignUp && (
              <div>
                <label className="label" htmlFor="orgName">Company or team name</label>
                <input id="orgName" className="input" value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Northwind Ops" autoComplete="organization" />
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-[6px] border border-[color:var(--danger)]/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                {error}
              </p>
            )}

            <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy !== null}>
              {busy === "form" ? <Loader2 size={16} className="animate-spin" /> : null}
              {isSignUp ? "Create workspace" : "Sign in"}
              {busy !== "form" && <ArrowRight size={16} />}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3 text-[0.6875rem] uppercase tracking-wider text-muted">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <button type="button" onClick={demo} className="btn btn-lg w-full" disabled={busy !== null}>
            {busy === "demo" ? <Loader2 size={16} className="animate-spin" /> : null}
            Continue with demo workspace
          </button>
          <p className="mt-2 text-center text-xs text-muted">Loads a sample B2B ops team with 4 workflows and run history.</p>

          <p className="mt-8 text-center text-sm text-muted">
            {isSignUp ? "Already have an account? " : "New to PapaFlow? "}
            <Link href={isSignUp ? "/sign-in" : "/sign-up"} className="font-semibold text-accent underline-offset-2 hover:underline">
              {isSignUp ? "Sign in" : "Create a workspace"}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
