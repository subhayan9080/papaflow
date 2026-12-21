import { redirect } from "next/navigation";
import { TemplatesView } from "@/components/templates-view";
import { countWorkflows } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { getPlan } from "@/lib/plans";
import { TEMPLATES } from "@/lib/templates";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/sign-in");
  const plan = getPlan(session.org.plan);
  return (
    <TemplatesView
      templates={TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, category: t.category, featured: Boolean(t.featured), nodes: t.graph.nodes.map((n) => ({ type: n.type, name: n.name })) }))}
      used={countWorkflows(session.org.id)}
      limit={plan.workflowLimit}
    />
  );
}
