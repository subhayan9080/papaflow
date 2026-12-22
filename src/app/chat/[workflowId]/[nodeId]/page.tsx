import type { Metadata } from "next";
import { getWorkflowByWebhook } from "@/lib/db";
import { refreshDbFromBlob } from "@/lib/persistence";
import { PublicChat } from "@/components/public-chat";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Chat · PapaFlow" };

export default async function PublicChatPage({ params }: { params: Promise<{ workflowId: string; nodeId: string }> }) {
  await refreshDbFromBlob();
  const { workflowId, nodeId } = await params;
  const wf = getWorkflowByWebhook(workflowId);
  const node = wf && wf.status === "published" ? wf.graph.nodes.find((n) => n.id === nodeId && n.type === "trigger.chat") : null;
  if (!wf || !node) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-12">
        <div className="card w-full max-w-[440px] p-8 text-center">
          <h1 className="text-xl font-semibold">This chat is not available</h1>
          <p className="mt-2 text-sm text-muted">The chat page may have been unpublished, or the link is incomplete.</p>
        </div>
      </main>
    );
  }
  return (
    <PublicChat
      workflowId={workflowId}
      nodeId={nodeId}
      title={wf.name}
      welcome={String(node.config.welcome ?? "Hi! Ask me anything.")}
    />
  );
}
