import { notFound, redirect } from "next/navigation";
import { WorkflowEditor } from "@/components/editor/workflow-editor";
import { getWorkflow, listCredentials, listRuns, listSchedulesForWorkflow } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { getPlan } from "@/lib/plans";
import type { RunWithSteps } from "@/lib/types";
import { getRunWithSteps } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function WorkflowEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ built?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const { id } = await params;
  const sp = await searchParams;
  const workflow = getWorkflow(id);
  if (!workflow || workflow.orgId !== session.org.id) notFound();

  const plan = getPlan(session.org.plan);
  const credentials = listCredentials(session.org.id).map((c) => ({ id: c.id, name: c.name, type: c.type }));
  const schedules = listSchedulesForWorkflow(workflow.id);
  const runs = listRuns(session.org.id, { workflowId: workflow.id, limit: 15 });
  let initialRun: RunWithSteps | null = null;
  const activeRun = runs.find((r) => r.status === "running" || r.status === "waiting");
  if (activeRun) initialRun = getRunWithSteps(activeRun.id);

  return (
    <WorkflowEditor
      initialWorkflow={workflow}
      credentials={credentials}
      plan={{ id: plan.id, name: plan.name, aiBuilder: plan.highlights.aiBuilder, schedules: plan.highlights.schedules, approvals: plan.highlights.approvals }}
      initialSchedules={schedules}
      initialRuns={runs}
      initialRun={initialRun}
      builtFromAi={sp.built === "1"}
    />
  );
}
