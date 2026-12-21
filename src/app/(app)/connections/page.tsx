import { redirect } from "next/navigation";
import { ConnectionsView } from "@/components/connections-view";
import { countCredentials, listCredentials } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { getPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function ConnectionsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const plan = getPlan(session.org.plan);
  return (
    <ConnectionsView
      initialCredentials={listCredentials(session.org.id).map((c) => ({ id: c.id, name: c.name, type: c.type, createdAt: c.createdAt }))}
      used={countCredentials(session.org.id)}
      limit={plan.credentialLimit}
      planName={plan.name}
    />
  );
}
