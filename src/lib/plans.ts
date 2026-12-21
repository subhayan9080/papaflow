import type { PlanId } from "./types";

export interface PlanDef {
  id: PlanId;
  name: string;
  price: number;
  tagline: string;
  runLimit: number;
  workflowLimit: number;
  credentialLimit: number;
  features: string[];
  highlights: Record<string, boolean>;
}

export const PLANS: PlanDef[] = [
  {
    id: "starter",
    name: "Starter",
    price: 0,
    tagline: "For trying automations on one team.",
    runLimit: 500,
    workflowLimit: 5,
    credentialLimit: 3,
    highlights: { schedules: false, approvals: false, aiBuilder: false, formTrigger: true },
    features: ["5 active workflows", "500 runs / month", "3 connections", "Webhook and form triggers", "7-day run history"],
  },
  {
    id: "pro",
    name: "Pro",
    price: 49,
    tagline: "For teams running automations every day.",
    runLimit: 25000,
    workflowLimit: 50,
    credentialLimit: 25,
    highlights: { schedules: true, approvals: true, aiBuilder: true, formTrigger: true },
    features: ["50 active workflows", "25,000 runs / month", "25 connections", "Schedules, approvals and AI builder", "90-day run history"],
  },
  {
    id: "scale",
    name: "Scale",
    price: 199,
    tagline: "For companies with automations in production.",
    runLimit: 250000,
    workflowLimit: 500,
    credentialLimit: 200,
    highlights: { schedules: true, approvals: true, aiBuilder: true, formTrigger: true },
    features: ["500 active workflows", "250,000 runs / month", "200 connections", "Priority execution queue", "Unlimited run history"],
  },
];

export function getPlan(id: string): PlanDef {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

export type GatedFeature = "schedules" | "approvals" | "aiBuilder";

export function planAllows(plan: string, feature: GatedFeature): boolean {
  return Boolean(getPlan(plan).highlights[feature]);
}

export function planLimit(plan: string): number {
  return getPlan(plan).runLimit;
}
