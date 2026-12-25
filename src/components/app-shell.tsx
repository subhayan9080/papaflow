"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronDown,
  CircleHelp,
  Command,
  History,
  Home,
  LayoutGrid,
  LoaderCircle,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Search,
  Sun,
  Workflow as WorkflowIcon,
  X,
} from "lucide-react";
import { clearSessionToken } from "./session-sync";

interface OrgOption {
  id: string;
  name: string;
  plan: string;
}

interface AppShellProps {
  user: { name: string; email: string };
  org: { id: string; name: string; plan: string };
  orgs: OrgOption[];
  usage: number;
  runLimit: number;
  waitingCount: number;
  children: React.ReactNode;
}

const RAIL = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/workflows", label: "Workflows", icon: WorkflowIcon },
  { href: "/runs", label: "Runs", icon: History },
  { href: "/templates", label: "Templates", icon: LayoutGrid },
  { href: "/connections", label: "Connections", icon: Plug },
  { href: "/help", label: "Help", icon: CircleHelp },
];

interface PanelItem {
  label: string;
  href?: string;
  badge?: "plan";
}

const PANEL_SECTIONS: { title: string; items: PanelItem[] }[] = [
  {
    title: "Organization",
    items: [
      { href: "/dashboard", label: "Dashboard" },
      { label: "Analytics" },
      { label: "Team members" },
      { label: "User roles" },
      { href: "/settings", label: "Settings" },
    ],
  },
  {
    title: "My plan",
    items: [
      { label: "Subscription", badge: "plan" },
      { label: "Run usage" },
      { label: "Billing" },
    ],
  },
  {
    title: "Utilities",
    items: [
      { label: "Variables" },
      { label: "API keys" },
      { label: "Audit log" },
      { label: "Notifications" },
    ],
  },
];

interface SearchHit {
  id: string;
  title: string;
  snippet: string;
  status: string;
}

function isActive(pathname: string, href: string) {
  if (href === "/home" || href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "PF";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function AppShell({ user, org, orgs, usage, runLimit, waitingCount, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [switching, setSwitching] = useState(false);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchReload, setSearchReload] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const root = document.documentElement.dataset.theme;
    setTheme(root === "dark" ? "dark" : root === "light" ? "light" : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem("pf_panel") === "closed") setPanelOpen(false);
    } catch {
      /* ignore */
    }
  }, []);

  function togglePanel() {
    setPanelOpen((open) => {
      const next = !open;
      try {
        localStorage.setItem("pf_panel", next ? "open" : "closed");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  useEffect(() => {
    setMobileOpen(false);
    setAvatarOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!avatarOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) setAvatarOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setAvatarOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [avatarOpen]);

  const openSearch = useCallback(() => {
    setQuery("");
    setHits([]);
    setSearchError("");
    setSearchOpen(true);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (searchOpen) setSearchOpen(false);
        else openSearch();
      }
      if (e.key === "Escape" && searchOpen) setSearchOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen, openSearch]);

  useEffect(() => {
    if (!searchOpen) return;
    const id = window.setTimeout(() => searchInputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const term = query.trim();
    setSearchError("");
    if (!term) {
      setHits([]);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    const id = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}&type=workflow&limit=6`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Search is unavailable right now.");
        if (!cancelled) setHits(Array.isArray(data.results) ? data.results : []);
      } catch (err) {
        if (!cancelled) {
          setHits([]);
          setSearchError(err instanceof Error ? err.message : "Search is unavailable right now.");
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [query, searchOpen, searchReload]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("pf_theme", next);
    } catch {
      /* ignore */
    }
  }

  async function switchOrg(orgId: string) {
    if (orgId === org.id) return;
    setSwitching(true);
    try {
      await fetch("/api/auth/org", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orgId }) });
      router.refresh();
      window.location.href = "/home";
    } finally {
      setSwitching(false);
    }
  }

  async function signOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    clearSessionToken();
    window.location.assign("/sign-in");
  }

  const userInitials = initials(user.name);
  const usagePct = Math.min(100, Math.round((usage / Math.max(1, runLimit)) * 100));

  const railNav = (
    <nav className="pf-rail-nav" aria-label="Primary">
      {RAIL.map((item) => {
        const Icon = item.icon;
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`pf-rail-item${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
          >
            <span className="pf-rail-icon">
              <Icon size={20} strokeWidth={2} aria-hidden="true" />
              {item.href === "/runs" && waitingCount > 0 && <span className="pf-rail-dot" aria-hidden="true" />}
            </span>
            <span className="pf-rail-label">{item.label}</span>
            {item.href === "/runs" && waitingCount > 0 && <span className="sr-only">{waitingCount} waiting for approval</span>}
          </Link>
        );
      })}
    </nav>
  );

  const planLabel = org.plan.charAt(0).toUpperCase() + org.plan.slice(1);

  function renderPanel(idPrefix: string) {
    return (
      <div className="pf-panel-inner">
        <div className="pf-panel-org">
          <span className="pf-panel-org-mark" aria-hidden="true">
            {org.name.trim().charAt(0).toUpperCase() || "P"}
          </span>
          <div className="pf-ws-switch pf-panel-org-switch">
            <label htmlFor={`${idPrefix}-org-switch`} className="sr-only">Workspace</label>
            <select
              id={`${idPrefix}-org-switch`}
              className="pf-org-select pf-org-panel"
              value={org.id}
              onChange={(e) => switchOrg(e.target.value)}
              disabled={switching}
              aria-label="Switch workspace"
              title={orgs.find((o) => o.id === org.id)?.name ?? org.name}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
            <ChevronDown size={15} className="pf-ws-chevron" aria-hidden="true" />
          </div>
        </div>

        {PANEL_SECTIONS.map((section) => (
          <div className="pf-panel-section" key={section.title}>
            <p className="pf-panel-title">{section.title}</p>
            <nav className="pf-subnav" aria-label={section.title}>
              {section.items.map((item) => {
                if (item.href) {
                  const active = isActive(pathname, item.href);
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      className={`pf-subnav-item${active ? " is-active" : ""}`}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <span className="pf-subnav-label">{item.label}</span>
                      {item.badge === "plan" && <span className="pf-subnav-badge">{planLabel}</span>}
                    </Link>
                  );
                }
                return (
                  <span
                    key={item.label}
                    className="pf-subnav-item is-disabled"
                    aria-disabled="true"
                    title="Coming soon"
                  >
                    <span className="pf-subnav-label">{item.label}</span>
                    {item.badge === "plan" && <span className="pf-subnav-badge">{planLabel}</span>}
                    <span className="pf-subnav-soon">Coming soon</span>
                  </span>
                );
              })}
            </nav>
          </div>
        ))}
      </div>
    );
  }

  const avatarMenu = (
    <div className="pf-avatar-wrap" ref={avatarRef}>
      <button
        type="button"
        className="pf-avatar pf-avatar-btn"
        onClick={() => setAvatarOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={avatarOpen}
        aria-label={`Account menu for ${user.name}`}
        title={user.name}
      >
        {userInitials}
      </button>
      {avatarOpen && (
        <div className="pf-avatar-menu" role="menu" aria-label="Account">
          <div className="pf-avatar-id">
            <span className="pf-avatar" aria-hidden="true">{userInitials}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{user.name}</span>
              <span className="block truncate text-xs text-muted">{user.email}</span>
            </span>
          </div>
          <div className="pf-plan-card pf-plan-card-menu">
            <p className="pf-plan-name">{org.plan.charAt(0).toUpperCase() + org.plan.slice(1)} plan</p>
            <div className="pf-plan-track" role="meter" aria-valuemin={0} aria-valuemax={runLimit} aria-valuenow={usage} aria-label="Monthly run usage">
              <span style={{ width: `${usagePct}%` }} />
            </div>
            <p className="pf-plan-usage tabular">{usage.toLocaleString()} of {runLimit.toLocaleString()} runs this month</p>
          </div>
          <div className="pf-avatar-menu-list">
            <Link href="/welcome" role="menuitem" className="pf-avatar-item" onClick={() => setAvatarOpen(false)}>
              Welcome
            </Link>
            <button type="button" role="menuitem" className="pf-avatar-item" onClick={toggleTheme}>
              {theme === "dark" ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
            <button type="button" role="menuitem" className="pf-avatar-item" onClick={signOut}>
              <LogOut size={15} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="pf-shell" data-panel={panelOpen ? "open" : "closed"} data-drawer={mobileOpen ? "open" : "closed"}>
      <a href="#main-content" className="pf-skip">Skip to content</a>

      <aside className="pf-rail" aria-label="PapaFlow" aria-hidden={mobileOpen || undefined}>
        <Link href="/home" className="pf-rail-logo" aria-label="PapaFlow home">
          <span aria-hidden="true">P</span>
        </Link>
        {railNav}
      </aside>

      <aside id="pf-side-panel" className="pf-panel" aria-label="Workspace navigation" aria-hidden={mobileOpen || undefined}>
        {renderPanel("desktop")}
      </aside>

      <div className="pf-shell-body" aria-hidden={mobileOpen || undefined}>
        <header className="pf-topbar">
          <button type="button" className="pf-icon-btn pf-mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open menu" aria-expanded={mobileOpen}>
            <Menu size={21} aria-hidden="true" />
          </button>

          <Link href="/home" className="pf-mobile-brand" aria-label="PapaFlow home">
            <span className="pf-logo-mark" aria-hidden="true">P</span>
            <span>PapaFlow</span>
          </Link>

          <button
            type="button"
            className="pf-icon-btn pf-panel-toggle"
            onClick={togglePanel}
            aria-label={panelOpen ? "Hide side panel" : "Show side panel"}
            aria-expanded={panelOpen}
            aria-controls="pf-side-panel"
            title={panelOpen ? "Hide side panel" : "Show side panel"}
          >
            {panelOpen ? <PanelLeftClose size={19} aria-hidden="true" /> : <PanelLeftOpen size={19} aria-hidden="true" />}
          </button>

          <button type="button" className="pf-search-trigger" onClick={openSearch} aria-label="Search workflows (Ctrl+K)">
            <Search size={16} aria-hidden="true" />
            <span className="pf-search-placeholder">Search... (Ctrl+K)</span>
            <span className="pf-search-shortcut" aria-hidden="true"><Command size={11} />K</span>
          </button>

          <button type="button" className="pf-icon-btn pf-search-mobile" onClick={openSearch} aria-label="Search workflows">
            <Search size={20} aria-hidden="true" />
          </button>

          <div className="pf-topbar-spacer" />

          <Link href="/workflows?new=1" className="pf-new-btn" aria-label="New workflow">
            <Plus size={16} aria-hidden="true" />
            <span>New workflow</span>
          </Link>

          <Link href="/help" className="pf-icon-btn pf-desktop-only" aria-label="Help center" title="Help center">
            <CircleHelp size={19} aria-hidden="true" />
          </Link>

          <Link href="/runs?status=waiting" className="pf-icon-btn pf-desktop-only pf-bell" aria-label={waitingCount > 0 ? `Notifications: ${waitingCount} waiting for approval` : "Notifications"} title="Approvals">
            <Bell size={19} aria-hidden="true" />
            {waitingCount > 0 && <span className="pf-bell-dot" aria-hidden="true" />}
          </Link>

          <button type="button" className="pf-icon-btn pf-desktop-only" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title="Toggle theme">
            {theme === "dark" ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          </button>

          {avatarMenu}
        </header>

        <main id="main-content" className="pf-main" tabIndex={-1}>
          {children}
        </main>
      </div>

      {mobileOpen && (
        <div className="pf-drawer" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" className="pf-drawer-backdrop" aria-label="Close menu" onClick={() => setMobileOpen(false)} />
          <div className="pf-drawer-panel pf-drawer-panel-rail">
            <aside className="pf-rail pf-rail-drawer" aria-label="PapaFlow">
              <Link href="/home" className="pf-rail-logo" aria-label="PapaFlow home" onClick={() => setMobileOpen(false)}>
                <span aria-hidden="true">P</span>
              </Link>
              {railNav}
            </aside>
            <div className="pf-panel pf-panel-drawer">{renderPanel("mobile")}</div>
            <button type="button" className="pf-drawer-close pf-drawer-close-rail" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {searchOpen && (
        <div className="pf-search-overlay" role="dialog" aria-modal="true" aria-label="Search workflows">
          <button type="button" className="pf-drawer-backdrop" aria-label="Close search" onClick={() => setSearchOpen(false)} />
          <div className="pf-search-dialog">
            <div className="pf-search-field">
              {searchLoading ? <LoaderCircle size={17} className="animate-spin text-muted" aria-hidden="true" /> : <Search size={17} className="text-muted" aria-hidden="true" />}
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && hits[0]) {
                    setSearchOpen(false);
                    router.push(`/workflows/${hits[0].id}`);
                  }
                }}
                placeholder="Search workflows by name, node or description..."
                aria-label="Search workflows"
                autoComplete="off"
              />
              <button type="button" className="pf-search-close" onClick={() => setSearchOpen(false)} aria-label="Close search">
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <div className="pf-search-results" aria-live="polite">
              {!query.trim() && (
                <div className="pf-search-hint">
                  <p className="text-sm font-medium">Find a workflow fast</p>
                  <p className="mt-1 text-xs text-muted">Type a workflow name, an app like Slack, or a phrase from its description. Press Enter to open the first match.</p>
                  <p className="mt-3 text-xs text-muted"><span className="kbd">Ctrl</span> <span className="kbd">K</span> opens search · <span className="kbd">Esc</span> closes it</p>
                </div>
              )}
              {query.trim() && searchLoading && hits.length === 0 && !searchError && (
                <div className="space-y-2 p-3">
                  <div className="skeleton h-11 w-full" />
                  <div className="skeleton h-11 w-full" />
                  <div className="skeleton h-11 w-full" />
                </div>
              )}
              {query.trim() && searchError && (
                <div className="pf-search-state">
                  <p className="text-sm font-medium">Search could not run</p>
                  <p className="mt-1 text-xs text-muted">{searchError}</p>
                  <button type="button" className="btn btn-sm mt-3" onClick={() => setSearchReload((n) => n + 1)}>Try again</button>
                </div>
              )}
              {query.trim() && !searchLoading && !searchError && hits.length === 0 && (
                <div className="pf-search-state">
                  <p className="text-sm font-medium">No workflows match “{query.trim()}”</p>
                  <p className="mt-1 text-xs text-muted">Try a shorter phrase, or create a new workflow from your description.</p>
                  <Link href="/home" className="btn btn-sm mt-3" onClick={() => setSearchOpen(false)}>Describe it on Home</Link>
                </div>
              )}
              {hits.length > 0 && (
                <ul className="pf-search-list">
                  {hits.map((hit) => (
                    <li key={hit.id}>
                      <Link href={`/workflows/${hit.id}`} className="pf-search-hit" onClick={() => setSearchOpen(false)}>
                        <span className="pf-search-hit-icon" aria-hidden="true"><WorkflowIcon size={16} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{hit.title}</span>
                          <span className="block truncate text-xs text-muted">{hit.snippet}</span>
                        </span>
                        <span className={`badge badge-${hit.status === "published" ? "success" : "neutral"}`}>{hit.status}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
