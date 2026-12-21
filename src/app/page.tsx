import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getCurrentSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "PapaFlow — Automate the busywork. Keep the judgement.",
  description:
    "PapaFlow turns repetitive B2B processes into durable workflows with a visual canvas, AI builder, 8 native connectors and human approval gates.",
};

export default async function Home() {
  const session = await getCurrentSession();
  return <LandingPage isAuthenticated={Boolean(session)} />;
}
