export type ModelPreference = "auto" | "fast" | "quality";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

type EnvMap = Record<string, string | undefined>;

interface ResolvedProvider {
  name: string;
  call: (messages: ChatMessage[], preference: ModelPreference, fetchImpl: typeof fetch) => Promise<string>;
}

function providerFromEnv(env: EnvMap): ResolvedProvider | null {
  if (env.OPENAI_API_KEY) {
    const key = env.OPENAI_API_KEY;
    return {
      name: "OpenAI",
      call: async (messages, pref, fetchImpl) => {
        const model = pref === "quality" ? env.OPENAI_MODEL_QUALITY ?? "gpt-4o" : env.OPENAI_MODEL ?? "gpt-4o-mini";
        const baseUrl = (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
        const res = await fetchImpl(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages }),
        });
        const data = (await res.json().catch(() => null)) as any;
        if (!res.ok) throw new Error(data?.error?.message ?? `OpenAI request failed (${res.status})`);
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text !== "string") throw new Error("OpenAI returned an empty response.");
        return text;
      },
    };
  }
  if (env.ANTHROPIC_API_KEY) {
    const key = env.ANTHROPIC_API_KEY;
    return {
      name: "Anthropic",
      call: async (messages, pref, fetchImpl) => {
        const model =
          pref === "quality"
            ? env.ANTHROPIC_MODEL_QUALITY ?? "claude-sonnet-4-5"
            : env.ANTHROPIC_MODEL ?? "claude-haiku-4-5-20251001";
        const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
        const rest = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
        const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model, max_tokens: 1500, system: system || undefined, messages: rest }),
        });
        const data = (await res.json().catch(() => null)) as any;
        if (!res.ok) throw new Error(data?.error?.message ?? `Anthropic request failed (${res.status})`);
        const text = Array.isArray(data?.content)
          ? data.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("")
          : "";
        if (!text) throw new Error("Anthropic returned an empty response.");
        return text;
      },
    };
  }
  if (env.OPENROUTER_API_KEY) {
    const key = env.OPENROUTER_API_KEY;
    return {
      name: "OpenRouter",
      call: async (messages, pref, fetchImpl) => {
        const model =
          pref === "quality"
            ? env.OPENROUTER_MODEL_QUALITY ?? "anthropic/claude-sonnet-4.5"
            : env.OPENROUTER_MODEL ?? "openai/gpt-4o-mini";
        const res = await fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages }),
        });
        const data = (await res.json().catch(() => null)) as any;
        if (!res.ok) throw new Error(data?.error?.message ?? `OpenRouter request failed (${res.status})`);
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text !== "string") throw new Error("OpenRouter returned an empty response.");
        return text;
      },
    };
  }
  const gemini = env.GEMINI_API_KEY ?? env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (gemini) {
    return {
      name: "Google Gemini",
      call: async (messages, pref, fetchImpl) => {
        const model = pref === "quality" ? env.GEMINI_MODEL_QUALITY ?? "gemini-2.5-pro" : env.GEMINI_MODEL ?? "gemini-2.5-flash";
        const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
        const contents = messages
          .filter((m) => m.role !== "system")
          .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
        const res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(gemini)}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents }),
          },
        );
        const data = (await res.json().catch(() => null)) as any;
        if (!res.ok) throw new Error(data?.error?.message ?? `Gemini request failed (${res.status})`);
        const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("");
        if (!text) throw new Error("Gemini returned an empty response.");
        return text;
      },
    };
  }
  return null;
}

export function aiProviderName(env: EnvMap): string | null {
  return providerFromEnv(env)?.name ?? null;
}

export async function chatComplete(
  messages: ChatMessage[],
  opts: { preference?: ModelPreference; fetchImpl?: typeof fetch; env?: EnvMap } = {},
): Promise<{ text: string; provider: string }> {
  const env = opts.env ?? process.env;
  const provider = providerFromEnv(env);
  if (!provider) {
    throw new Error(
      "No AI provider key found. Add OPENAI_API_KEY, ANTHROPIC_API_KEY, OPENROUTER_API_KEY or GEMINI_API_KEY to the workspace environment.",
    );
  }
  const text = await provider.call(messages, opts.preference ?? "auto", opts.fetchImpl ?? fetch);
  return { text, provider: provider.name };
}
