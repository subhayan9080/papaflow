import { redirect } from "next/navigation";
import { WelcomeHome } from "@/components/welcome-home";
import { countWorkflows, usageThisMonth } from "@/lib/db";
import { getPlan } from "@/lib/plans";
import { getCurrentSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const org = session.org;
  const plan = getPlan(org.plan);
  return (
    <WelcomeHome
      firstName={session.user.name.split(" ")[0]}
      orgName={org.name}
      planName={plan.name}
      workflows={countWorkflows(org.id)}
      workflowLimit={plan.workflowLimit}
      runs={usageThisMonth(org.id)}
      runLimit={plan.runLimit}
    />
  );
}
