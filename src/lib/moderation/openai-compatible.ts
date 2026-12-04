import { z } from "astro/zod";
import type { BlogEnv } from "../db/env";
import {
  applyConfidenceGuard,
  assertHttpEndpointUrl,
  DEFAULT_MODERATION_TIMEOUT_MS,
  LlmModerationOutputSchema,
  MODERATION_SYSTEM_PROMPT,
  type ModerationInput,
  type ModerationProvider,
  ModerationProviderError,
  type ModerationResult,
  parseStructuredJsonResponse,
  postJsonWithTimeout,
  sanitizeErrorMessage,
  wrapUntrustedComment,
} from "./types";

export const DEFAULT_OPENAI_COMPATIBLE_MODEL = "gpt-4o-mini";

const ChatCompletionResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.union([
            z.string(),
            z.array(
              z.object({
                type: z.string().optional(),
                text: z.string().optional(),
              }),
            ),
          ]),
        }),
      }),
    )
    .min(1),
});

export interface OpenAiCompatibleProviderOptions {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

function buildChatCompletionsUrl(rawBaseUrl: string): string {
  const normalized = assertHttpEndpointUrl(rawBaseUrl.trim(), "openai_compatible").replace(
    /\/+$/,
    "",
  );
  if (normalized.endsWith("/chat/completions")) {
    return normalized;
  }
  return `${normalized}/chat/completions`;
}

function extractMessageText(
  content: z.infer<typeof ChatCompletionResponseSchema>["choices"][number]["message"]["content"],
): string {
  if (typeof content === "string") {
    return content;
  }
  return content
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

/**
 * Default Phase 3 moderation provider targeting any OpenAI-compatible
 * `/chat/completions` endpoint (OpenAI, DeepSeek, or AI Gateway).
 */
export class OpenAiCompatibleModerationProvider implements ModerationProvider {
  readonly id = "openai_compatible" as const;
  readonly version: string;

  private readonly endpointUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(env: BlogEnv, options: OpenAiCompatibleProviderOptions = {}) {
    const rawBaseUrl =
      options.baseUrl ?? env.OPENAI_MODERATION_BASE_URL ?? env.OPENAI_COMPATIBLE_BASE_URL;
    const rawApiKey =
      options.apiKey ?? env.OPENAI_MODERATION_API_KEY ?? env.OPENAI_COMPATIBLE_API_KEY;
    const rawModel = options.model ?? env.OPENAI_MODERATION_MODEL ?? env.OPENAI_COMPATIBLE_MODEL;

    this.model = rawModel?.trim() || DEFAULT_OPENAI_COMPATIBLE_MODEL;
    this.version = `openai-compatible:${this.model}`;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_MODERATION_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? globalThis.fetch;

    if (!rawBaseUrl?.trim()) {
      throw new ModerationProviderError(
        this.id,
        "Missing OPENAI_MODERATION_BASE_URL for openai_compatible moderation provider.",
        { providerVersion: this.version },
      );
    }

    if (!rawApiKey?.trim()) {
      throw new ModerationProviderError(
        this.id,
        "Missing OPENAI_MODERATION_API_KEY for openai_compatible moderation provider.",
        { providerVersion: this.version },
      );
    }

    this.apiKey = rawApiKey.trim();
    this.endpointUrl = buildChatCompletionsUrl(rawBaseUrl);
  }

  async moderate(input: ModerationInput): Promise<ModerationResult> {
    const payload = {
      model: this.model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: MODERATION_SYSTEM_PROMPT },
        { role: "user", content: wrapUntrustedComment(input) },
      ],
    };

    try {
      const envelopeRaw = await postJsonWithTimeout({
        url: this.endpointUrl,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: payload,
        timeoutMs: this.timeoutMs,
        fetchImpl: this.fetchImpl,
        provider: this.id,
        providerVersion: this.version,
        secrets: [this.apiKey],
        httpErrorLabel: "OpenAI-compatible moderation",
      });

      const envelope = ChatCompletionResponseSchema.safeParse(envelopeRaw);
      if (!envelope.success) {
        throw new ModerationProviderError(
          this.id,
          `Invalid OpenAI-compatible response envelope: ${envelope.error.issues[0]?.message ?? "schema mismatch"}`,
          { providerVersion: this.version },
        );
      }

      const rawContent = extractMessageText(envelope.data.choices[0].message.content);
      const parsedJson = parseStructuredJsonResponse(rawContent);
      const validated = LlmModerationOutputSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new ModerationProviderError(
          this.id,
          `Invalid moderation JSON output: ${validated.error.issues[0]?.message ?? "schema mismatch"}`,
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
      throw new ModerationProviderError(this.id, sanitizeErrorMessage(err, [this.apiKey]), {
        providerVersion: this.version,
        cause: err,
      });
    }
  }
}
