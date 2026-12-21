"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Plug,
  Settings,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { BrandMark } from "./brand";
import { clearSessionToken } from "./session-sync";

interface ShellProps {
  user: { name: string; email: string };
  org: { id: string; name: string; plan: string };
  orgs: { id: string; name: string; plan: string }[];
  usage: number;
  runLimit: number;
  waitingCount: number;
  children: React.ReactNode;
}

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/workflows", label: "Workflows", icon: Workflow },
  { href: "/runs", label: "Runs", icon: History },
  { href: "/templates", label: "Templates", icon: LayoutGrid },
  { href: "/connections", label: "Connections", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const attr = document.documentElement.dataset.theme;
    const prefers = window.matchMedia("(prefers-color-scheme: dark)").matches;
    setDark(attr ? attr === "dark" : prefers);
  }, []);
  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      localStorage.setItem("pf_theme", next ? "dark" : "light");
    } catch {
      // storage unavailable
    }
  }
  return (
    <button type="button" className="btn btn-ghost btn-icon" onClick={toggle} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Light theme" : "Dark theme"}>
      {dark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}

export function AppShell({ user, org, orgs, usage, runLimit, waitingCount, children }: ShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const pct = Math.min(100, Math.round((usage / Math.max(1, runLimit)) * 100));

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  async function switchOrg(orgId: string) {
    if (orgId === org.id) return;
    setSwitching(true);
    await fetch("/api/auth/org", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId }) });
    router.refresh();
    window.location.href = "/dashboard";
  }

  async function signOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    clearSessionToken();
    window.location.assign("/sign-in");
  }

  const sidebar = (
    <div className="flex h-full flex-col gap-1">
      <div className="flex items-center justify-between px-4 pb-4 pt-5">
        <Link href="/dashboard" className="flex items-center gap-2 text-[1.05rem] font-semibold tracking-tight">
          <BrandMark size={26} />
          PapaFlow
        </Link>
        <button type="button" className="btn btn-ghost btn-icon lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X size={18} />
        </button>
      </div>

      <div className="px-3 pb-3">
        <label className="sr-only" htmlFor="org-switch">Workspace</label>
        <div className="relative">
          <select
            id="org-switch"
            className="select appearance-none pr-8 text-sm font-medium"
            value={org.id}
            disabled={switching}
            onChange={(e) => switchOrg(e.target.value)}
          >
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
          <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-10 items-center gap-2.5 rounded-[6px] px-3 text-sm font-medium transition-colors ${
                active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-fg"
              }`}
            >
              <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
              <span className="flex-1">{item.label}</span>
              {item.href === "/runs" && waitingCount > 0 && (
                <span className="badge badge-warning tabular">{waitingCount}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mx-3 mb-3 rounded-[10px] border border-border bg-surface-2/60 p-3">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-medium text-muted">Runs this month</span>
          <span className="tabular font-semibold">{usage.toLocaleString()}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Monthly run usage">
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(2, pct)}%` }} />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[0.6875rem] text-muted">
          <span>{pct}% of {runLimit.toLocaleString()}</span>
          <Link href="/settings" className="font-semibold text-accent hover:underline">Plan</Link>
        </div>
      </div>

      <div className="flex items-center gap-2.5 border-t border-border px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
          {user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium leading-tight">{user.name}</div>
          <div className="truncate text-[0.6875rem] text-muted">{user.email}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-icon" onClick={signOut} aria-label="Sign out" title="Sign out">
          <LogOut size={16} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r border-border bg-surface lg:block">{sidebar}</aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={19} />
          </button>
          <Link href="/dashboard" className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <BrandMark size={24} />
            PapaFlow
          </Link>
          <ThemeToggle />
        </header>

        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close menu" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-[272px] max-w-[85vw] overflow-y-auto border-r border-border bg-surface shadow-md">
              {sidebar}
            </div>
          </div>
        )}

        <main className="min-w-0 flex-1">
          <div className="hidden justify-end px-6 pt-3 lg:flex">
            <ThemeToggle />
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
