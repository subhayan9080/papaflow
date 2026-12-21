"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CornerDownRight } from "lucide-react";

interface ChainStep {
  kind: "trigger" | "core" | "branch" | "ai" | "app";
  label: string;
  note: string;
}

interface TemplateTab {
  tab: string;
  kicker: string;
  name: string;
  description: string;
  chain: ChainStep[];
  branchNote: string;
  meta: string[];
}

const TABS: TemplateTab[] = [
  {
    tab: "Sales",
    kicker: "Sales · featured template",
    name: "Lead intake and routing",
    description:
      "Score every form submission, send hot leads to Slack and Airtable, and nurture the rest by email.",
    chain: [
      { kind: "trigger", label: "Lead form", note: "Hosted form · 5 fields" },
      { kind: "core", label: "Score lead", note: "Code node · budget + notes" },
      { kind: "branch", label: "Hot lead?", note: "If · score > 50" },
      { kind: "app", label: "Alert sales", note: "Slack · #sales-leads" },
      { kind: "app", label: "Save to pipeline", note: "Airtable · Leads" },
    ],
    branchNote: "Warm leads skip Slack and get a nurture email through Resend instead.",
    meta: ["6 nodes", "5 edges", "Runs on every form submission"],
  },
  {
    tab: "Support",
    kicker: "Support · featured template",
    name: "AI support triage",
    description:
      "Classify incoming tickets with an AI agent, open a GitHub issue for urgent bugs, and log the rest in Notion.",
    chain: [
      { kind: "trigger", label: "Ticket webhook", note: "Webhook trigger · secret included" },
      { kind: "ai", label: "Classify ticket", note: "AI Agent · URGENT or NORMAL" },
      { kind: "branch", label: "Urgent?", note: "If · text contains URGENT" },
      { kind: "app", label: "Open bug issue", note: "GitHub · issue with ticket body" },
      { kind: "app", label: "Log in Notion", note: "Notion · page with AI triage" },
    ],
    branchNote: "Urgent tickets open a GitHub issue. Everything else is logged in Notion.",
    meta: ["5 nodes", "4 edges", "AI Agent + branch"],
  },
  {
    tab: "Finance",
    kicker: "Finance · approval gate",
    name: "Approval-gated refund",
    description:
      "Pause refund requests until a manager approves, then confirm the customer by email.",
    chain: [
      { kind: "trigger", label: "Refund request", note: "Hosted form · amount + reason" },
      { kind: "app", label: "Manager approval", note: "Approval · waits for a decision" },
      { kind: "app", label: "Confirm refund", note: "Resend · only after approval" },
    ],
    branchNote: "Send it back and the run cancels before the confirmation email ever runs.",
    meta: ["3 nodes", "2 edges", "Requires Pro or Scale"],
  },
  {
    tab: "Ops",
    kicker: "Operations · inbound requests",
    name: "Notion CRM sync",
    description:
      "Every inbound request becomes a Notion page and a Discord ping for the account team.",
    chain: [
      { kind: "trigger", label: "Contact form", note: "Hosted form · 3 fields" },
      { kind: "app", label: "Add to CRM", note: "Notion · create page" },
      { kind: "app", label: "Ping account team", note: "Discord · channel message" },
    ],
    branchNote: "Every request lands in Notion before the account team is pinged.",
    meta: ["3 nodes", "2 edges", "No code required"],
  },
];

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function TemplateGallery() {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduce = useReducedMotion();
  const current = TABS[active];

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = index === TABS.length - 1 ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? TABS.length - 1 : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;

    event.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Template categories"
        className="grid w-full grid-cols-4 gap-1 rounded-2xl border border-border bg-[var(--surface-2)] p-1 sm:inline-flex sm:w-auto sm:rounded-full"
      >
        {TABS.map((item, index) => (
          <button
            key={item.tab}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            id={`template-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={active === index}
            aria-controls="template-panel"
            tabIndex={active === index ? 0 : -1}
            className="pf-tab px-2 sm:px-6"
            onClick={() => setActive(index)}
            onKeyDown={(event) => onTabKeyDown(event, index)}
          >
            {item.tab}
          </button>
        ))}
      </div>

      <div className="pf-card mt-5 overflow-hidden" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={current.tab}
            id="template-panel"
            role="tabpanel"
            aria-labelledby={`template-tab-${active}`}
            initial={reduce ? { y: 0 } : { y: 8 }}
            animate={{ y: 0 }}
            exit={reduce ? { y: 0 } : { y: -6 }}
            transition={{ duration: reduce ? 0.01 : 0.2, ease: EASE }}
            className="grid lg:grid-cols-[1.02fr_0.98fr]"
          >
            <div className="p-5 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <p className="pf-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                  {current.kicker}
                </p>
                <span className="pf-badge hidden sm:inline-flex">From the library</span>
              </div>
              <ol className="mt-5" aria-label={`${current.name} steps`}>
                {current.chain.map((step, index) => (
                  <li key={step.label} className="pf-chain-step" data-kind={step.kind}>
                    <span className="pf-chain-index" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="text-[0.9375rem] font-semibold leading-tight tracking-[-0.015em]">{step.label}</p>
                      <p className="pf-mono mt-1 text-[10px] leading-relaxed text-muted sm:text-[11px]">{step.note}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col border-t border-border bg-[var(--surface-2)] p-5 sm:p-8 lg:border-l lg:border-t-0">
              <h3 className="pf-h3">{current.name}</h3>
              <p className="pf-copy mt-3 text-[0.9375rem] sm:text-base">{current.description}</p>

              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-border bg-[var(--surface)] p-3.5">
                <CornerDownRight size={15} className="mt-0.5 flex-none text-[var(--accent)]" aria-hidden="true" />
                <p className="text-[0.8125rem] leading-relaxed text-[var(--text)]">{current.branchNote}</p>
              </div>

              <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Template details">
                {current.meta.map((item) => (
                  <li key={item} className="pf-badge normal-case tracking-normal">
                    {item}
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-6">
                <Link href="/templates" className="pf-btn pf-btn-secondary min-h-11">
                  Browse all templates
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
