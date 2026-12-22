import type { Metadata } from "next";
import { getWorkflowByWebhook } from "@/lib/db";
import { refreshDbFromBlob } from "@/lib/persistence";
import { PublicForm, type PublicFormField } from "@/components/public-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Form · PapaFlow" };

function parseFields(raw: unknown): PublicFormField[] {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((f) => f && typeof f === "object" && typeof (f as PublicFormField).key === "string")
      .slice(0, 20)
      .map((f: Record<string, unknown>) => ({ key: String(f.key), label: String(f.label ?? f.key), type: String(f.type ?? "text") }));
  } catch {
    return [];
  }
}

export default async function PublicFormPage({ params }: { params: Promise<{ workflowId: string; nodeId: string }> }) {
  await refreshDbFromBlob();
  const { workflowId, nodeId } = await params;
  const wf = getWorkflowByWebhook(workflowId);
  const node = wf && wf.status === "published" ? wf.graph.nodes.find((n) => n.id === nodeId && n.type === "trigger.form") : null;
  if (!wf || !node) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-12">
        <div className="card w-full max-w-[440px] p-8 text-center">
          <h1 className="text-xl font-semibold">This form is not available</h1>
          <p className="mt-2 text-sm text-muted">The form may have been unpublished, or the link is incomplete. Ask the team that shared it for a new link.</p>
        </div>
      </main>
    );
  }
  return (
    <PublicForm
      workflowId={workflowId}
      nodeId={nodeId}
      title={String(node.config.title ?? "Form")}
      description={String(node.config.description ?? "")}
      fields={parseFields(node.config.fields)}
    />
  );
}
