import { randomInt } from "node:crypto";
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { redactForAi } from "./redact";

/**
 * AWS Bedrock Converse API client (zero-data-training enterprise AI covered by AWS credits).
 * Used as the primary AI provider whenever AWS_BEDROCK_MODEL + AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY
 * are set; failures fall back cleanly to the OpenAI-compatible AI_API_KEY provider and then rules.
 */

let cached: { key: string; client: BedrockRuntimeClient } | null = null;

function bedrockClient(): BedrockRuntimeClient {
  const e = env();
  const cacheKey = `${e.AWS_REGION}:${e.AWS_ACCESS_KEY_ID}`;
  if (!cached || cached.key !== cacheKey) {
    cached = {
      key: cacheKey,
      client: new BedrockRuntimeClient({
        region: e.AWS_REGION,
        credentials: {
          accessKeyId: e.AWS_ACCESS_KEY_ID,
          secretAccessKey: e.AWS_SECRET_ACCESS_KEY,
        },
      }),
    };
  }
  return cached.client;
}

export function bedrockEnabled(): boolean {
  const e = env();
  return Boolean(e.AWS_BEDROCK_MODEL && e.AWS_ACCESS_KEY_ID && e.AWS_SECRET_ACCESS_KEY);
}

function stripFences(s: string): string {
  return s.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

export async function callBedrockJson<S extends z.ZodType>(opts: {
  task: string;
  system: string;
  user: string;
  schema: S;
  timeoutMs?: number;
  retries?: number;
  makeError: (reason: "disabled" | "timeout" | "http" | "invalid-output", message: string) => Error;
}): Promise<{ data: z.output<S>; model: string }> {
  const modelId = env().AWS_BEDROCK_MODEL;
  const client = bedrockClient();
  let lastErr: Error | undefined;

  const attempts = 1 + (opts.retries ?? 2);
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const started = performance.now();
    try {
      const res = await client.send(
        new ConverseCommand({
          modelId,
          system: [{ text: `${opts.system}\nReturn only valid JSON matching the required fields, with no markdown fences or extra commentary.` }],
          messages: [{ role: "user", content: [{ text: redactForAi(opts.user) }] }],
          inferenceConfig: { temperature: 0, maxTokens: 1024 },
        }),
        { abortSignal: AbortSignal.timeout(opts.timeoutMs ?? 12_000) },
      );
      const latencyMs = Math.round(performance.now() - started);
      const blocks = res.output?.message?.content ?? [];
      const text = blocks
        .map((b) => (typeof b.text === "string" ? b.text : ""))
        .join("")
        .trim();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(stripFences(text)) : null;
      } catch {
        json = null;
      }
      const parsed = opts.schema.safeParse(json);
      if (parsed.success) {
        log.info({ ai: { provider: "aws-bedrock", task: opts.task, attempt, latencyMs, model: modelId } }, "ai ok");
        return { data: parsed.data, model: modelId };
      }
      lastErr = opts.makeError("invalid-output", `${opts.task}: AWS Bedrock output did not match the expected shape`);
      log.warn({ ai: { provider: "aws-bedrock", task: opts.task, attempt, latencyMs, model: modelId } }, "ai invalid output");
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      const timedOut = name === "TimeoutError" || name === "AbortError";
      const nonRetryable = name === "AccessDeniedException" || name === "ValidationException" || name === "ResourceNotFoundException";
      lastErr = opts.makeError(
        timedOut ? "timeout" : "http",
        `${opts.task}: AWS Bedrock ${timedOut ? "timed out" : `failed (${name || "error"}): ${err instanceof Error ? err.message : String(err)}`}`,
      );
      log.warn({ ai: { provider: "aws-bedrock", task: opts.task, attempt, error: lastErr.message } }, "ai bedrock error");
      if (nonRetryable) throw lastErr;
    }

    if (attempt < attempts) {
      const throttled = lastErr?.message.includes("Throttling") ?? false;
      await new Promise((r) => setTimeout(r, (throttled ? 1_200 : 300) * attempt + randomInt(0, 200)));
    }
  }

  throw lastErr ?? opts.makeError("http", `${opts.task}: AWS Bedrock unavailable`);
}
