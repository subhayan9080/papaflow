import { redirect } from "next/navigation";
import { HomeView } from "@/components/home/home-view";
import { getPlan, planAllows } from "@/lib/plans";
import { getCurrentSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const plan = getPlan(session.org.plan);
  const firstName = session.user.name.trim().split(/\s+/)[0] || "there";
  return <HomeView firstName={firstName} planName={plan.name} aiEnabled={planAllows(session.org.plan, "aiBuilder")} />;
}
