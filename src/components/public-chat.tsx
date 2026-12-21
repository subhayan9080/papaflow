"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { BrandMark } from "./brand";

interface Msg {
  role: "user" | "assistant";
  content: string;
  error?: boolean;
}

export function PublicChat({ workflowId, nodeId, title, welcome }: { workflowId: string; nodeId: string; title: string; welcome: string }) {
  const [messages, setMessages] = useState<Msg[]>([{ role: "assistant", content: welcome }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch(`/api/chat/${workflowId}/${nodeId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessages((m) => [...m, { role: "assistant", content: data.error ?? "Sorry, something went wrong. Try again.", error: true }]);
      } else {
        setMessages((m) => [...m, { role: "assistant", content: data.reply ?? "Done." }]);
      }
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: "Could not reach the server. Check your connection and try again.", error: true }]);
    }
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen flex-col items-center px-3 py-6 sm:px-5 sm:py-10">
      <div className="flex w-full max-w-[640px] items-center gap-2 text-sm font-semibold tracking-tight">
        <BrandMark size={22} /> {title}
      </div>
      <div className="card mt-4 flex h-[calc(100dvh-140px)] min-h-[420px] w-full max-w-[640px] flex-col overflow-hidden shadow-md">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5" aria-live="polite">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-[14px] px-3.5 py-2.5 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "rounded-br-[4px] bg-accent text-accent-fg"
                    : m.error
                      ? "rounded-bl-[4px] border border-[color:var(--danger)]/30 bg-danger-soft text-danger"
                      : "rounded-bl-[4px] border border-border bg-surface-2"
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-[14px] rounded-bl-[4px] border border-border bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
                <Loader2 size={13} className="animate-spin" /> Working on it…
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
        <form onSubmit={send} className="flex items-center gap-2 border-t border-border p-3">
          <label className="sr-only" htmlFor="chat-input">Message</label>
          <input
            id="chat-input"
            className="input flex-1"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message…"
            maxLength={2000}
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary btn-icon" disabled={busy || !input.trim()} aria-label="Send message">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </main>
  );
}
