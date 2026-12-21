import { notFound, redirect } from "next/navigation";
import { RunDetail } from "@/components/run-detail";
import { getRunWithSteps } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const { id } = await params;
  const run = getRunWithSteps(id);
  if (!run || run.orgId !== session.org.id) notFound();
  return <RunDetail initialRun={run} />;
}
