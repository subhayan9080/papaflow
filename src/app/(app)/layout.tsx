import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getPlan } from "@/lib/plans";
import { listOrgsForUser, listRuns, usageThisMonth } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const orgs = listOrgsForUser(session.user.id).map((o) => ({ id: o.id, name: o.name, plan: o.plan }));
  const plan = getPlan(session.org.plan);
  const usage = usageThisMonth(session.org.id);
  const waitingCount = listRuns(session.org.id, { status: "waiting", limit: 20 }).length;
  return (
    <AppShell
      user={{ name: session.user.name, email: session.user.email }}
      org={{ id: session.org.id, name: session.org.name, plan: session.org.plan }}
      orgs={orgs}
      usage={usage}
      runLimit={plan.runLimit}
      waitingCount={waitingCount}
    >
      {children}
    </AppShell>
  );
}
