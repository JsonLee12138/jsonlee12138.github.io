import type { BlogEnv } from "../db/env";
import {
  applyConfidenceGuard,
  DEFAULT_MODERATION_TIMEOUT_MS,
  LlmModerationOutputSchema,
  MODERATION_SYSTEM_PROMPT,
  type ModerationInput,
  type ModerationProvider,
  ModerationProviderError,
  type ModerationResult,
  parseStructuredJsonResponse,
  runWithTimeout,
  sanitizeErrorMessage,
  wrapUntrustedComment,
} from "./types";

export const DEFAULT_WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export interface WorkersAiRunner {
  run(model: string, inputs: Record<string, unknown>, options?: unknown): Promise<unknown>;
}

export interface WorkersAiProviderOptions {
  ai?: BlogEnv["AI"] | WorkersAiRunner;
  model?: string;
  timeoutMs?: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractWorkersAiPayload(raw: unknown): unknown {
  if (typeof raw === "string") {
    return parseStructuredJsonResponse(raw);
  }

  if (!isPlainRecord(raw)) {
    return raw;
  }

  if ("decision" in raw) {
    return raw;
  }

  const candidate =
    "response" in raw
      ? raw.response
      : isPlainRecord(raw.result) && "response" in raw.result
        ? raw.result.response
        : Array.isArray(raw.choices) &&
            isPlainRecord(raw.choices[0]) &&
            isPlainRecord(raw.choices[0].message)
          ? raw.choices[0].message.content
          : undefined;

  if (typeof candidate === "string") {
    return parseStructuredJsonResponse(candidate);
  }

  if (candidate !== undefined) {
    return candidate;
  }

  return raw;
}

/**
 * Optional Cloudflare Workers AI native `env.AI` moderation provider slot
 * (`MODERATION_PROVIDER=workers_ai` or `cloud_llm` with `LLM_PROVIDER_MODE=workers_ai`).
 */
export class WorkersAiModerationProvider implements ModerationProvider {
  readonly id = "workers_ai" as const;
  readonly version: string;

  private readonly ai: WorkersAiRunner;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(env: BlogEnv, options: WorkersAiProviderOptions = {}) {
    const binding = options.ai ?? env.AI;
    this.model = options.model?.trim() || DEFAULT_WORKERS_AI_MODEL;
    this.version = `workers-ai:${this.model}`;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_MODERATION_TIMEOUT_MS;

    if (!binding || typeof binding.run !== "function") {
      throw new ModerationProviderError(
        this.id,
        "Missing Cloudflare Workers AI binding (env.AI) for workers_ai moderation provider.",
        { providerVersion: this.version },
      );
    }

    this.ai = binding as WorkersAiRunner;
  }

  async moderate(input: ModerationInput): Promise<ModerationResult> {
    const promptInputs = {
      messages: [
        { role: "system", content: MODERATION_SYSTEM_PROMPT },
        { role: "user", content: wrapUntrustedComment(input) },
      ],
      temperature: 0,
      response_format: { type: "json_object" },
    };

    try {
      const rawOutput = await runWithTimeout(
        () => this.ai.run(this.model, promptInputs),
        this.timeoutMs,
        this.id,
        this.version,
      );

      const candidate = extractWorkersAiPayload(rawOutput);
      const validated = LlmModerationOutputSchema.safeParse(candidate);
      if (!validated.success) {
        throw new ModerationProviderError(
          this.id,
          `Invalid Workers AI moderation JSON output: ${validated.error.issues[0]?.message ?? "schema mismatch"}`,
          { providerVersion: this.version },
        );
      }

      return applyConfidenceGuard({
        ...validated.data,
        providerVersion: this.version,
      });
    } catch (err) {
      if (err instanceof ModerationProviderError) {
        throw err;
      }
      throw new ModerationProviderError(this.id, sanitizeErrorMessage(err), {
        providerVersion: this.version,
        cause: err,
      });
    }
  }
}
