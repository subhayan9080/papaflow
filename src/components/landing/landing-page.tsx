"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Check,
  Code2,
  GitBranch,
  KeyRound,
  Layers,
  Lock,
  Menu,
  Play,
  Plus,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Webhook,
  Workflow,
  X,
} from "lucide-react";
import { BrandMark, BrandWord } from "@/components/brand";
import { ApprovalQueue } from "./approval-queue";
import { BuilderChecklist } from "./builder-checklist";
import { ApprovalNodeDemo, RunLedger, WorkflowMap } from "./how-visuals";
import { Reveal } from "./reveal";
import { TemplateGallery } from "./template-gallery";
import { ThresholdDemo } from "./threshold-demo";

const NAV_LINKS = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Templates", href: "#templates" },
  { label: "Guardrails", href: "#guardrails" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
];

const CONNECTORS = [
  { mark: "SL", name: "Slack" },
  { mark: "DI", name: "Discord" },
  { mark: "TG", name: "Telegram" },
  { mark: "NO", name: "Notion" },
  { mark: "ST", name: "Stripe" },
  { mark: "GH", name: "GitHub" },
  { mark: "RE", name: "Resend" },
  { mark: "AT", name: "Airtable" },
];

const STEPS = [
  {
    title: "Shape it.",
    body: "Describe the process in plain English, or drag the first node onto the canvas. The AI builder drafts a working flow with triggers, branches and approvals already wired.",
    bullets: [
      "AI builder on Pro and above; the canvas on every plan",
      "Start from a sentence, a blank canvas or a template",
      "Nodes arrive wired, ready to edit or run",
    ],
  },
  {
    title: "Connect it.",
    body: "Every workflow starts with a real trigger: a hosted form, a webhook, a schedule, a chat page or a click. Then pass data between native apps and any HTTP endpoint using expressions.",
    bullets: [
      "Form, chat, webhook, schedule and manual triggers",
      "8 native apps plus HTTP, If, Set and Code nodes",
      "Variables like {{ $json.email }} carry data down the flow",
    ],
  },
  {
    title: "Put a person on the big calls.",
    body: "Drop in an Approval node. The run waits with its state intact, notifies your reviewer if Slack is connected, and resumes only when they approve. Send it back and downstream steps never run.",
    bullets: [
      "Approval nodes and schedules on Pro and above",
      "Run state stays saved while the workflow waits",
      "Approve to continue; send back to cancel",
    ],
  },
  {
    title: "See exactly what happened.",
    body: "Open any run for a step-by-step log with inputs, outputs and timing. Filter by status, search across workflows, and let live logs follow a run through to completion.",
    bullets: [
      "Step-by-step input, output and timing",
      "Filter runs by status and find them by workflow",
      "7-day history on Starter, 90 days on Pro, unlimited on Scale",
    ],
  },
];

const PLANS = [
  {
    name: "Starter",
    price: 0,
    tagline: "For trying automations on one team.",
    features: ["5 active workflows", "500 runs / month", "3 connections", "Webhook and form triggers", "7-day run history"],
    cta: "Start free",
    note: "Canvas, hosted forms and webhook triggers included.",
    featured: false,
  },
  {
    name: "Pro",
    price: 49,
    tagline: "For teams running automations every day.",
    features: ["50 active workflows", "25,000 runs / month", "25 connections", "Schedules, approvals and AI builder", "90-day run history"],
    cta: "Choose Pro",
    note: "Adds schedules, approval gates and the AI builder.",
    featured: true,
  },
  {
    name: "Scale",
    price: 199,
    tagline: "For companies with automations in production.",
    features: ["500 active workflows", "250,000 runs / month", "200 connections", "Priority execution queue", "Unlimited run history"],
    cta: "Choose Scale",
    note: "Everything in Pro, sized for production volumes.",
    featured: false,
  },
];

const FAQS = [
  {
    q: "Do I need to know how to code?",
    a: "No. Start from a template, a hosted form or a plain-English prompt, then edit nodes on the canvas. When you want more control, Code, HTTP and expressions like {{ $json.email }} are there for you.",
  },
  {
    q: "How do approvals work when a run pauses?",
    a: "Add an Approval node anywhere in a workflow. The run moves to Waiting with its state saved, and your reviewer approves or sends it back from Runs. Slack can be notified when a connection is configured. Approving resumes at the next step; sending it back cancels the run before downstream nodes execute.",
  },
  {
    q: "Which plan includes approvals and the AI builder?",
    a: "Both are on Pro and above, along with schedules and 90-day run history. Starter is free and includes 5 active workflows, 500 runs a month, 3 connections, webhook and form triggers, and 7-day history.",
  },
  {
    q: "Which tools can I connect?",
    a: "Eight native apps are built in: Slack, Discord, Telegram, Notion, Stripe, GitHub, Resend and Airtable. A generic HTTP request node covers anything else that speaks JSON.",
  },
  {
    q: "Where are API keys and tokens stored?",
    a: "Credentials are encrypted at rest with AES-256-GCM. After you save one, the API never returns the secret to the browser. Every workflow, run, credential and setting is scoped to your workspace.",
  },
  {
    q: "Does this demo charge my card?",
    a: "No. This live demo takes no payment details. Choosing a plan changes the limits on your workspace immediately, so you can see exactly what unlocks.",
  },
];

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <div className="pf-landing">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-[var(--accent)] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--accent-fg)]"
      >
        Skip to content
      </a>
      <SiteHeader isAuthenticated={isAuthenticated} />
      <main id="main">
        <Hero isAuthenticated={isAuthenticated} />
        <ConnectorStrip />
        <HowItWorks />
        <TemplateSection />
        <GuardrailSection />
        <FeatureSection />
        <PricingSection isAuthenticated={isAuthenticated} />
        <FaqSection />
        <ClosingCta isAuthenticated={isAuthenticated} />
      </main>
      <SiteFooter isAuthenticated={isAuthenticated} />
    </div>
  );
}

function SiteHeader({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [open, setOpen] = useState(false);
  const primaryHref = isAuthenticated ? "/dashboard" : "/sign-up";
  const primaryLabel = isAuthenticated ? "Open dashboard" : "Start free";

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <header className="pf-site-header sticky top-0 z-50 border-b border-border/70">
      <div className="pf-container flex h-[4.25rem] items-center justify-between gap-4">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2.5 rounded-lg text-[1.1rem] font-semibold tracking-[-0.025em]"
          onClick={() => setOpen(false)}
          aria-label="PapaFlow home"
        >
          <BrandMark size={30} />
          PapaFlow
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="pf-nav-link">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-1.5 lg:flex">
          {!isAuthenticated ? (
            <Link href="/sign-in" className="pf-btn pf-btn-ghost min-h-11">
              Sign in
            </Link>
          ) : null}
          <Link href={primaryHref} className="pf-btn pf-btn-primary min-h-11 px-5">
            {primaryLabel}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          className="pf-btn pf-btn-secondary pf-menu-toggle min-h-11 min-w-11 px-3"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            id="mobile-nav"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.25rem)] overflow-y-auto border-b border-border bg-[var(--surface)] shadow-[var(--pf-card-shadow-sm)]"
          >
            <nav aria-label="Mobile" className="pf-container flex flex-col py-3">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center justify-between border-b border-border text-[0.95rem] font-medium text-[var(--text)]"
                >
                  {link.label}
                  <ArrowRight size={15} className="text-muted" aria-hidden="true" />
                </Link>
              ))}
              <div className={`mt-4 grid gap-2 ${isAuthenticated ? "grid-cols-1" : "grid-cols-2"}`}>
                {!isAuthenticated ? (
                  <Link href="/sign-in" onClick={() => setOpen(false)} className="pf-btn pf-btn-secondary">
                    Sign in
                  </Link>
                ) : null}
                <Link href={primaryHref} onClick={() => setOpen(false)} className="pf-btn pf-btn-primary">
                  {primaryLabel}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </nav>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

function Hero({ isAuthenticated }: { isAuthenticated: boolean }) {
  const primaryHref = isAuthenticated ? "/dashboard" : "/sign-up";
  const primaryLabel = isAuthenticated ? "Open dashboard" : "Start free";

  return (
    <section className="pf-hero pb-14 pt-10 sm:pb-20 sm:pt-14 lg:pb-24 lg:pt-20">
      <div className="pf-container grid items-center gap-12 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-10 xl:gap-16">
        <Reveal y={18} className="min-w-0">
          <p className="pf-pill">
            <span className="pf-live-dot" aria-hidden="true" />
            Build flows. Keep humans in the loop.
          </p>

          <h1 className="pf-display mt-6">
            Automate the busywork.
            <span className="block text-[var(--accent)]">Keep the judgement.</span>
          </h1>

          <p className="pf-lead mt-6">
            PapaFlow turns repetitive B2B processes into durable workflows. Build on a visual canvas or describe it to
            the AI builder, connect your stack, and pause for approval when a step needs a person.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href={primaryHref} className="pf-btn pf-btn-primary w-full px-6 sm:w-auto">
              {primaryLabel}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link href="/sign-in" className="pf-btn pf-btn-secondary w-full px-6 sm:w-auto">
              <Play size={15} aria-hidden="true" />
              Try the demo
            </Link>
          </div>

          <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2.5 text-[0.8125rem] text-muted">
            {["Starter is free", "AI builder + approvals on Pro", "Demo workspace, no setup"].map((item) => (
              <li key={item} className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent)]" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={0.1} y={22} className="mx-auto min-w-0 w-full max-w-[35rem] lg:mx-0 lg:max-w-none">
          <ApprovalQueue />
        </Reveal>
      </div>
    </section>
  );
}

function ConnectorStrip() {
  return (
    <section
      aria-label="Native integrations"
      className="border-y border-border bg-[var(--surface)]"
    >
      <div className="pf-container flex flex-col gap-4 py-5 md:flex-row md:items-center md:gap-8">
        <p className="pf-mono shrink-0 text-[10px] font-semibold uppercase leading-relaxed tracking-[0.14em] text-muted md:max-w-[8.5rem]">
          Connects natively to
        </p>
        <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-3 min-[420px]:grid-cols-4 xl:grid-cols-8">
          {CONNECTORS.map((connector) => (
            <li key={connector.name} className="pf-connector">
              <span className="pf-connector-mark" aria-hidden="true">
                {connector.mark}
              </span>
              <span className="truncate">{connector.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HowItWorks() {
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  const panelRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const panels = panelRefs.current.filter((panel): panel is HTMLDivElement => panel !== null);
    if (!panels.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const index = Number((entry.target as HTMLElement).dataset.index);
          if (!Number.isNaN(index)) setActive(index);
        });
      },
      { rootMargin: "-42% 0px -42% 0px", threshold: 0 },
    );

    panels.forEach((panel) => observer.observe(panel));
    return () => observer.disconnect();
  }, []);

  function goToStep(index: number) {
    const panel = panelRefs.current[index];
    if (!panel) return;
    panel.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  }

  const current = STEPS[active] ?? STEPS[0];

  return (
    <section id="how-it-works" className="pf-section scroll-mt-20">
      <div className="pf-container">
        <Reveal className="max-w-3xl">
          <p className="pf-eyebrow">How PapaFlow works</p>
          <h2 className="pf-h2 mt-4">From “we should automate this” to a run you can audit.</h2>
          <p className="pf-lead mt-5">
            Four steps, one workspace. Start with a sentence or a blank canvas, then add people only where judgement
            matters.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-10 lg:mt-16 lg:grid-cols-[minmax(0,0.84fr)_minmax(0,1.16fr)] lg:gap-14 xl:gap-24">
          <div className="hidden lg:block">
            <div className="sticky top-28">
              <div role="tablist" aria-label="How PapaFlow works" aria-orientation="vertical" className="space-y-1.5">
                {STEPS.map((step, index) => (
                  <button
                    key={step.title}
                    type="button"
                    role="tab"
                    aria-selected={active === index}
                    aria-controls={`how-panel-${index}`}
                    id={`how-tab-${index}`}
                    data-active={active === index}
                    className="pf-step-button"
                    onClick={() => goToStep(index)}
                  >
                    <span className="pf-step-num" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-[1.05rem] font-semibold tracking-[-0.02em]">{step.title}</span>
                  </button>
                ))}
              </div>

              <div className="mt-6 rounded-2xl border border-border bg-[var(--surface-2)] p-5">
                <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                  Step {String(active + 1).padStart(2, "0")}
                </p>
                <p className="pf-copy mt-2.5 text-[0.95rem]">{current.body}</p>
                <ul className="mt-4 space-y-2.5">
                  {current.bullets.map((bullet) => (
                    <li key={bullet} className="flex gap-2.5 text-[0.8125rem] leading-relaxed text-[var(--text)]">
                      <Check size={15} className="mt-0.5 flex-none text-[var(--accent)]" aria-hidden="true" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div>
            {STEPS.map((step, index) => (
              <div
                key={step.title}
                id={`how-panel-${index}`}
                ref={(node) => {
                  panelRefs.current[index] = node;
                }}
                data-index={index}
                role="tabpanel"
                aria-labelledby={`how-tab-${index}`}
                className="scroll-mt-24 pb-14 last:pb-0 lg:flex lg:min-h-[76vh] lg:flex-col lg:justify-center lg:pb-0"
              >
                <div className="mb-5 lg:hidden">
                  <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                    Step {String(index + 1).padStart(2, "0")}
                  </p>
                  <h3 className="pf-h3 mt-2">{step.title}</h3>
                  <p className="pf-copy mt-2.5 text-[0.9375rem]">{step.body}</p>
                  <ul className="mt-4 space-y-2">
                    {step.bullets.map((bullet) => (
                      <li key={bullet} className="flex gap-2.5 text-[0.8125rem] leading-relaxed text-[var(--text)]">
                        <Check size={15} className="mt-0.5 flex-none text-[var(--accent)]" aria-hidden="true" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <StepVisual index={index} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function StepVisual({ index }: { index: number }) {
  return (
    <div className="lg:mx-auto lg:w-full lg:max-w-[36rem]">
      {index === 0 ? <BuilderChecklist /> : null}
      {index === 1 ? <WorkflowMap /> : null}
      {index === 2 ? <ApprovalNodeDemo /> : null}
      {index === 3 ? <RunLedger /> : null}
    </div>
  );
}

function TemplateSection() {
  return (
    <section id="templates" className="pf-section scroll-mt-20 border-y border-border bg-[var(--surface-2)]">
      <div className="pf-container">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <Reveal className="max-w-2xl">
            <p className="pf-eyebrow">Template library</p>
            <h2 className="pf-h2 mt-4">Start from a blueprint, not a blank page.</h2>
            <p className="pf-lead mt-5">
              Seven working templates cover the processes teams ask for first. Open one, make it yours, and run it
              the same afternoon.
            </p>
          </Reveal>
          <Reveal delay={0.08}>
            <Link href="/templates" className="pf-btn pf-btn-secondary">
              See all 7 templates
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </Reveal>
        </div>

        <Reveal delay={0.08} className="mt-9">
          <TemplateGallery />
        </Reveal>
      </div>
    </section>
  );
}

function GuardrailSection() {
  return (
    <section id="guardrails" className="pf-section scroll-mt-20">
      <div className="pf-container grid items-center gap-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16 xl:gap-24">
        <Reveal>
          <p className="pf-eyebrow">Approval gates</p>
          <h2 className="pf-h2 mt-4">A person on the big calls. Automatically.</h2>
          <p className="pf-lead mt-5">
            Automation should not mean giving up control. Put a human approval exactly where risk lives, and let
            everything routine run straight through.
          </p>

          <ul className="mt-8 space-y-5">
            {[
              {
                title: "Waits without losing state.",
                copy: "The run pauses at the Approval node. Earlier steps are not repeated when someone finally decides.",
              },
              {
                title: "Approve means continue.",
                copy: "One decision releases the next step in the flow, with the decision recorded on the run.",
              },
              {
                title: "Send back means stop.",
                copy: "A rejected approval cancels the run immediately. Downstream nodes never execute.",
              },
            ].map((item) => (
              <li key={item.title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Check size={14} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[0.975rem] font-semibold tracking-[-0.015em]">{item.title}</h3>
                  <p className="pf-copy mt-1 text-[0.9375rem]">{item.copy}</p>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-7 text-sm text-muted">
            Approval nodes are included on{" "}
            <a href="#pricing" className="font-medium text-[var(--text)] underline decoration-[var(--accent)] underline-offset-4">
              Pro and Scale
            </a>
            .
          </p>
        </Reveal>

        <Reveal delay={0.1} y={20}>
          <ThresholdDemo />
        </Reveal>
      </div>
    </section>
  );
}

function FeatureCard({
  className,
  icon: Icon,
  badge,
  title,
  copy,
  dark = false,
  children,
}: {
  className?: string;
  icon: typeof Workflow;
  badge: string;
  title: string;
  copy: string;
  dark?: boolean;
  children?: ReactNode;
}) {
  return (
    <Reveal className={`${className ?? ""} h-full`}>
      <article className={`pf-feature h-full ${dark ? "pf-feature-dark" : ""}`}>
        <div className="flex items-start justify-between gap-3">
          <span className="pf-feature-icon">
            <Icon size={19} aria-hidden="true" />
          </span>
          <span className="pf-badge">{badge}</span>
        </div>
        <h3 className="mt-5 text-[1.2rem] font-semibold leading-tight tracking-[-0.027em] sm:text-[1.35rem]">
          {title}
        </h3>
        <p className={`mt-2.5 text-[0.9375rem] leading-relaxed ${dark ? "text-[#d3cec3]" : "text-muted"}`}>{copy}</p>
        {children ? <div className="mt-5">{children}</div> : null}
      </article>
    </Reveal>
  );
}

function FeatureSection() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="pf-section scroll-mt-20 border-y border-border bg-[var(--surface-2)]"
    >
      <div className="pf-container">
        <Reveal className="max-w-3xl">
          <p className="pf-eyebrow">The whole workspace</p>
          <h2 id="features-heading" className="pf-h2 mt-4">
            Everything the run needs, in one place.
          </h2>
          <p className="pf-lead mt-5">
            The canvas, the connections, the decisions and the paper trail. No extra glue code between them.
          </p>
        </Reveal>

        <div className="mt-11 grid grid-cols-1 gap-4 md:grid-cols-2 lg:mt-14 lg:grid-cols-12">
          <FeatureCard
            className="md:col-span-2 lg:col-span-7"
            icon={Sparkles}
            badge="AI builder on Pro"
            title="Build it by describing it — or by dragging nodes."
            copy="Describe the job in plain English and let the AI builder draft the flow, or shape every node yourself on the canvas. Start from a template instead of a blank page whenever you can."
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-[var(--surface-2)] p-3.5">
                <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">01 · Describe</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
                  “When a lead fills out the demo form, score it, alert sales and save the rest to Airtable.”
                </p>
                <p className="pf-mono mt-3 inline-flex items-center gap-1.5 text-[10px] font-medium text-accent">
                  <Sparkles size={12} aria-hidden="true" />
                  Draft ready · 6 nodes
                </p>
              </div>
              <div className="rounded-xl border border-border bg-[var(--surface-2)] p-3.5">
                <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">02 · Refine</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
                  Drag nodes, edit fields and test with real data. Every step stays visible on one canvas.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {["Trigger", "AI Agent", "If", "Slack", "Airtable"].map((chip) => (
                    <span
                      key={chip}
                      className="rounded-md border border-border bg-[var(--surface)] px-2 py-1 font-mono text-[10px] text-muted"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-5"
            icon={ShieldCheck}
            badge="Approval gates"
            title="A person on the big calls, by design."
            copy="Drop an Approval node anywhere. The run waits with its state intact, resumes on approve, and cancels before downstream steps on send back."
          >
            <ol className="flex flex-wrap items-center gap-2" aria-label="Example approval chain">
              <li className="rounded-lg border border-border bg-[var(--surface-2)] px-2.5 py-2 font-mono text-[10px] text-muted">
                If · amount &gt; 500
              </li>
              <li className="font-mono text-[11px] text-muted" aria-hidden="true">
                →
              </li>
              <li className="rounded-lg border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)] px-2.5 py-2 font-mono text-[10px] font-semibold text-accent">
                Approval · Finance
              </li>
              <li className="font-mono text-[11px] text-muted" aria-hidden="true">
                →
              </li>
              <li className="rounded-lg border border-border bg-[var(--surface-2)] px-2.5 py-2 font-mono text-[10px] text-muted">
                Resend · receipt
              </li>
            </ol>
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-4"
            icon={Webhook}
            badge="Every plan"
            title="Start from anything."
            copy="Hosted forms, chat pages, webhooks, schedules or a manual click. Every workflow webhook gets its own secret."
          >
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[0.8125rem]">
              {["Hosted form", "Chat page", "Webhook + secret", "Schedule", "Manual run", "HTTP request"].map((item) => (
                <li key={item} className="flex items-center gap-2 text-[var(--text)]">
                  <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent)]" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-4"
            icon={Lock}
            badge="Workspace-scoped"
            title="Secrets stay out of sight."
            copy="Credentials are encrypted at rest, never returned to the browser after saving, and scoped to one workspace."
            dark
          >
            <ul className="space-y-2.5 font-mono text-[11px]">
              {[
                ["Encryption", "AES-256-GCM"],
                ["Secret after save", "Never returned"],
                ["Access boundary", "One workspace"],
              ].map(([label, value]) => (
                <li key={label} className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5 last:border-b-0 last:pb-0">
                  <span className="text-[#a9a398]">{label}</span>
                  <span className="text-right font-semibold text-[#f7f4ed]">{value}</span>
                </li>
              ))}
            </ul>
          </FeatureCard>

          <FeatureCard
            className="lg:col-span-4"
            icon={ScrollText}
            badge="Run history"
            title="See exactly what happened."
            copy="Open any run for a step-by-step log with inputs, outputs and timing. Filter by status and follow live logs to completion."
          >
            <div className="space-y-2">
              {[
                ["01", "Refund request", "Completed", "var(--success)"],
                ["02", "Finance review", "Approved", "var(--accent)"],
                ["03", "Confirm refund", "Sent", "var(--success)"],
              ].map(([num, name, state, tone]) => (
                <div key={num} className="flex items-center gap-2.5 rounded-lg border border-border bg-[var(--surface-2)] px-3 py-2">
                  <span className="font-mono text-[10px] text-muted">{num}</span>
                  <span className="truncate text-xs font-medium text-[var(--text)]">{name}</span>
                  <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px]" style={{ color: tone }}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: tone }} aria-hidden="true" />
                    {state}
                  </span>
                </div>
              ))}
            </div>
            <p className="pf-mono mt-3 text-[10px] text-muted">7 days on Starter · 90 on Pro · unlimited on Scale</p>
          </FeatureCard>

          <Reveal className="md:col-span-2 lg:col-span-12">
            <article className="pf-feature gap-8 md:flex-row md:items-center md:justify-between">
              <div className="max-w-xl">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="pf-feature-icon">
                    <GitBranch size={19} aria-hidden="true" />
                  </span>
                  <span className="pf-badge">Core nodes</span>
                </div>
                <h3 className="mt-5 text-[1.2rem] font-semibold leading-tight tracking-[-0.027em] sm:text-[1.35rem]">
                  When the process gets specific, go deeper.
                </h3>
                <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-muted">
                  Branch with If, reshape data with Set, write JavaScript in Code, call any endpoint with HTTP, and
                  bring in AI where a rule is not enough.
                </p>
              </div>

              <ol className="flex max-w-xl flex-wrap items-center gap-2" aria-label="Core workflow nodes">
                {[
                  { label: "If", icon: GitBranch },
                  { label: "Set", icon: Layers },
                  { label: "Code", icon: Code2 },
                  { label: "HTTP", icon: Webhook },
                  { label: "AI Agent", icon: Sparkles },
                ].map((node, index) => (
                  <li key={node.label} className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-2 rounded-xl border border-border bg-[var(--surface-2)] px-3 py-2.5 text-[0.8125rem] font-semibold text-[var(--text)]">
                      <node.icon size={14} className="text-[var(--accent)]" aria-hidden="true" />
                      {node.label}
                    </span>
                    {index < 4 ? (
                      <ArrowRight size={14} className="text-muted" aria-hidden="true" />
                    ) : null}
                  </li>
                ))}
              </ol>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function PricingSection({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <section id="pricing" className="pf-section scroll-mt-20">
      <div className="pf-container">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="pf-eyebrow">Pricing</p>
          <h2 className="pf-h2 mt-4">Price it against the work you get back.</h2>
          <p className="pf-lead mx-auto mt-5">
            Start free. Move up when approvals, schedules and the AI builder start earning their place.
          </p>
        </Reveal>

        <div className="mx-auto mt-11 grid max-w-[68rem] gap-4 md:grid-cols-3 lg:mt-14">
          {PLANS.map((plan, index) => (
            <Reveal key={plan.name} delay={index * 0.07} className="h-full">
              <article className="pf-price-card h-full" data-featured={plan.featured ? "true" : "false"}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold tracking-[-0.02em]">{plan.name}</h3>
                  {plan.featured ? <span className="pf-badge pf-badge-accent">Most popular</span> : null}
                </div>
                <p className="mt-2 min-h-[2.6rem] text-sm leading-relaxed text-muted">{plan.tagline}</p>

                <div className="mt-6 flex items-end gap-2">
                  <span className="pf-price-num">${plan.price}</span>
                  <span className="pb-1 text-xs leading-snug text-muted">
                    per workspace
                    <br />
                    / month
                  </span>
                </div>

                <Link
                  href={isAuthenticated ? "/settings" : "/sign-up"}
                  className={`pf-btn mt-6 w-full ${plan.featured ? "pf-btn-primary" : "pf-btn-secondary"}`}
                >
                  {plan.cta}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>

                <div className="my-6 h-px bg-border" />

                <ul className="space-y-3" aria-label={`${plan.name} includes`}>
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-sm leading-relaxed text-[var(--text)]">
                      <Check size={15} className="mt-0.5 flex-none text-[var(--accent)]" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <p className="mt-auto pt-7 text-xs leading-relaxed text-muted">{plan.note}</p>
              </article>
            </Reveal>
          ))}
        </div>

        <p className="pf-mono mx-auto mt-6 max-w-2xl text-center text-[10px] leading-relaxed text-muted">
          This live demo takes no payment details. Choosing a plan changes your workspace limits immediately.
        </p>
      </div>
    </section>
  );
}

function FaqSection() {
  return (
    <section id="faq" className="pf-section scroll-mt-20 border-t border-border">
      <div className="pf-container grid gap-10 lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:gap-16 xl:gap-24">
        <Reveal>
          <p className="pf-eyebrow">FAQ</p>
          <h2 className="pf-h2 mt-4">Questions, answered.</h2>
          <p className="pf-lead mt-5 text-[1rem]">
            Still unsure whether PapaFlow fits your process? Open the demo workspace and try a flow before you decide.
          </p>
          <Link href="/sign-in" className="pf-btn pf-btn-secondary mt-6">
            <Play size={15} aria-hidden="true" />
            Open the demo workspace
          </Link>
        </Reveal>

        <Reveal delay={0.08}>
          <div className="border-t border-border">
            {FAQS.map((item, index) => (
              <details key={item.q} className="pf-faq-item" open={index === 0}>
                <summary>
                  <span>{item.q}</span>
                  <Plus size={18} className="pf-faq-icon" aria-hidden="true" />
                </summary>
                <p className="pf-faq-answer">{item.a}</p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function ClosingCta({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <section className="pb-14 sm:pb-20">
      <div className="pf-container">
        <Reveal y={18}>
          <div className="pf-cta-band px-6 py-12 sm:px-10 sm:py-16 lg:px-16 lg:py-20">
            <div className="max-w-2xl">
              <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#fbbf24]">
                Your next repeatable process
              </p>
              <h2 className="mt-4 text-[clamp(2rem,4.5vw,3.65rem)] font-[670] leading-[1.02] tracking-[-0.043em] text-[#fbfaf7]">
                Give every repeatable process a reliable path.
              </h2>
              <p className="mt-5 max-w-xl text-[1.0625rem] leading-relaxed text-[#d3cec3]">
                Start with a template, a sentence or a blank canvas. Add a human approval when the stakes are high —
                and get back to the work that needs you.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link
                  href={isAuthenticated ? "/dashboard" : "/sign-up"}
                  className="pf-btn pf-btn-primary w-full px-6 sm:w-auto"
                >
                  {isAuthenticated ? "Open dashboard" : "Start free"}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link href="/sign-in" className="pf-btn pf-btn-on-dark w-full px-6 sm:w-auto">
                  <Play size={15} aria-hidden="true" />
                  Try the demo workspace
                </Link>
              </div>
              <p className="pf-mono mt-5 text-[10px] uppercase tracking-[0.1em] text-[#a9a398]">
                No card in the demo · AI builder and approvals unlocked there
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function SiteFooter({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <footer className="pf-site-footer">
      <div className="pf-container py-12 sm:py-14">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)_minmax(0,0.7fr)]">
          <div>
            <Link href="/" className="inline-flex min-h-11 items-center rounded-lg" aria-label="PapaFlow home">
              <BrandWord />
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
              Workflow automation for B2B teams that need speed without giving up control.
            </p>
            <p className="pf-mono mt-5 text-[10px] uppercase tracking-[0.12em] text-muted">
              Visual canvas · Approvals · Run logs
            </p>
          </div>

          <nav aria-label="Product">
            <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Product</p>
            <ul className="mt-4 space-y-1">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="inline-flex min-h-9 items-center text-sm text-muted transition-colors hover:text-[var(--text)]">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Get started">
            <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Get started</p>
            <ul className="mt-4 space-y-1">
              <li>
                <Link href={isAuthenticated ? "/dashboard" : "/sign-up"} className="inline-flex min-h-9 items-center text-sm text-muted transition-colors hover:text-[var(--text)]">
                  {isAuthenticated ? "Open dashboard" : "Create a free workspace"}
                </Link>
              </li>
              <li>
                <Link href="/sign-in" className="inline-flex min-h-9 items-center text-sm text-muted transition-colors hover:text-[var(--text)]">
                  {isAuthenticated ? "Switch workspace" : "Sign in"}
                </Link>
              </li>
              <li>
                <Link href="/sign-in" className="inline-flex min-h-9 items-center text-sm text-muted transition-colors hover:text-[var(--text)]">
                  Demo workspace
                </Link>
              </li>
              <li>
                <Link href="/templates" className="inline-flex min-h-9 items-center text-sm text-muted transition-colors hover:text-[var(--text)]">
                  Template library
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 PapaFlow. Automation your team can explain.</p>
          <p className="pf-mono text-[10px] uppercase tracking-[0.1em]">Built for operations, support, finance and revenue teams</p>
        </div>
      </div>
    </footer>
  );
}
