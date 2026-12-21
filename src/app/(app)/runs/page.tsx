import { redirect } from "next/navigation";
import { RunsView } from "@/components/runs-view";
import { listRuns } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function RunsPage({ searchParams }: { searchParams: Promise<{ status?: string; workflowId?: string }> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const sp = await searchParams;
  const runs = listRuns(session.org.id, { limit: 100 });
  return <RunsView initialRuns={runs} initialStatus={sp.status ?? "all"} initialWorkflowId={sp.workflowId ?? ""} />;
}
