import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export interface AiRequest<T> { system: string; prompt: string; schema: z.ZodType<T>; maxTokens?: number }
export interface AiResponse<T> { data: T; model: string; inputTokens: number; outputTokens: number }

/** The only surface the application depends on. Add a vendor by implementing it. */
export interface AiProvider { id: string; model: string; generate<T>(req: AiRequest<T>): Promise<AiResponse<T>> }

const TIMEOUT = 90_000;

function anthropicProvider(): AiProvider {
  const model = process.env.AI_MODEL || "claude-opus-5-6";
  const client = new Anthropic({ timeout: TIMEOUT, maxRetries: 1 });
  return {
    id: "anthropic", model,
    async generate({ system, prompt, schema, maxTokens = 16000 }) {
      const r = await client.beta.messages.parse({
        model, max_tokens: maxTokens, system,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [{ role: "user", content: prompt }],
        output_config: { effort: "low", format: betaZodOutputFormat(schema) },
      });
      if (r.stop_reason !== "end_turn" || !r.parsed_output) throw new Error(`No usable output: ${r.stop_reason}`);
      return { data: schema.parse(r.parsed_output), model: r.model, inputTokens: r.usage.input_tokens + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0), outputTokens: r.usage.output_tokens };
    },
  };
}

/** Any endpoint that implements OpenAI-style chat completions with JSON schema output. */
function openAiCompatible(): AiProvider {
  const model = process.env.AI_MODEL || "";
  return {
    id: "openai", model,
    async generate({ system, prompt, schema, maxTokens = 16000 }) {
      const res = await openAiFetch("/chat/completions", {
        model, max_completion_tokens: maxTokens,
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema: z.toJSONSchema(schema) } },
      });
      const choice = res.choices?.[0];
      if (choice?.finish_reason !== "stop" || !choice.message?.content) throw new Error(`No usable output: ${choice?.finish_reason}`);
      return { data: schema.parse(JSON.parse(choice.message.content)), model: res.model ?? model, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 };
    },
  };
}

export async function openAiFetch(path: string, body: unknown) {
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error(`AI endpoint returned ${r.status}`);
  return r.json();
}

let override: AiProvider | null | undefined;
/** Tests inject a provider here. */
export const setAiProvider = (p: AiProvider | null | undefined) => void (override = p);

export function aiProvider(): AiProvider | null {
  if (override !== undefined) return override;
  if (process.env.AI_PROVIDER === "anthropic") return anthropicProvider();
  if (process.env.AI_PROVIDER === "openai" && process.env.OPENAI_API_KEY && process.env.AI_MODEL) return openAiCompatible();
  return null;
}
