import { redirect } from "next/navigation";
import { SettingsView } from "@/components/settings-view";
import { aiProviderName } from "@/lib/ai";
import { countCredentials, countWorkflows, listMembers, usageThisMonth } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { PLANS, getPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const org = session.org;
  const plan = getPlan(org.plan);
  return (
    <SettingsView
      org={{ id: org.id, name: org.name, plan: org.plan }}
      user={{ name: session.user.name, email: session.user.email, role: session.role }}
      members={listMembers(org.id)}
      plans={PLANS}
      usage={{ runs: usageThisMonth(org.id), workflows: countWorkflows(org.id), credentials: countCredentials(org.id) }}
      limits={{ runs: plan.runLimit, workflows: plan.workflowLimit, credentials: plan.credentialLimit }}
      aiProvider={aiProviderName(process.env)}
      planChangesLocked={process.env.NODE_ENV === "production"}
    />
  );
}
