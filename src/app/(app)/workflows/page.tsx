import { redirect } from "next/navigation";
import { WorkflowsView } from "@/components/workflows-view";
import { listCredentials, listRuns, listWorkflows } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { getPlan } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function WorkflowsPage({ searchParams }: { searchParams: Promise<{ new?: string; builder?: string }> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const params = await searchParams;
  const workflows = listWorkflows(session.org.id);
  const runs = listRuns(session.org.id, { limit: 200 });
  const lastRunByWorkflow: Record<string, { status: string; startedAt: number }> = {};
  for (const run of runs) {
    if (!lastRunByWorkflow[run.workflowId]) lastRunByWorkflow[run.workflowId] = { status: run.status, startedAt: run.startedAt };
  }
  const plan = getPlan(session.org.plan);
  const credentials = listCredentials(session.org.id).map((c) => ({ id: c.id, name: c.name, type: c.type }));
  return (
    <WorkflowsView
      initialWorkflows={workflows}
      lastRunByWorkflow={lastRunByWorkflow}
      plan={{ id: plan.id, name: plan.name, workflowLimit: plan.workflowLimit, aiBuilder: plan.highlights.aiBuilder }}
      credentials={credentials}
      autoNew={params.new === "1"}
      autoBuilder={params.builder === "1"}
    />
  );
}
