import type { BlogEnv } from "../db/env";
import {
  applyConfidenceGuard,
  assertHttpEndpointUrl,
  DEFAULT_MODERATION_TIMEOUT_MS,
  type ModerationInput,
  type ModerationProvider,
  ModerationProviderError,
  type ModerationResult,
  ModerationResultSchema,
  postJsonWithTimeout,
  sanitizeErrorMessage,
} from "./types";

export interface AdkHttpProviderOptions {
  endpoint?: string;
  token?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export interface AdkHttpRequestPayload {
  jobId: string;
  commentId: string;
  contentSlug: string;
  locale: ModerationInput["locale"];
  authorType: ModerationInput["authorType"];
  authorName: string;
  body: string;
  contextSummary?: string;
  createdAt: string;
}

/**
 * Frozen PRD Section 7.4 HTTP adapter for an external cloud ADK moderation service
 * (`MODERATION_PROVIDER=adk_http`).
 */
export class AdkHttpModerationProvider implements ModerationProvider {
  readonly id = "adk_http" as const;
  readonly version = "adk-http:v1";

  private readonly endpointUrl: string;
  private readonly token: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(env: BlogEnv, options: AdkHttpProviderOptions = {}) {
    const rawEndpoint = options.endpoint ?? env.ADK_MODERATION_ENDPOINT;
    const rawToken = options.token ?? env.ADK_MODERATION_TOKEN;

    this.timeoutMs = options.timeoutMs ?? DEFAULT_MODERATION_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? globalThis.fetch;

    if (!rawEndpoint?.trim()) {
      throw new ModerationProviderError(
        this.id,
        "Missing ADK_MODERATION_ENDPOINT for adk_http moderation provider.",
        { providerVersion: this.version },
      );
    }

    if (!rawToken?.trim()) {
      throw new ModerationProviderError(
        this.id,
        "Missing ADK_MODERATION_TOKEN for adk_http moderation provider.",
        { providerVersion: this.version },
      );
    }

    this.endpointUrl = assertHttpEndpointUrl(rawEndpoint.trim(), this.id);
    this.token = rawToken.trim();
  }

  async moderate(input: ModerationInput): Promise<ModerationResult> {
    const requestPayload: AdkHttpRequestPayload = {
      jobId: input.jobId,
      commentId: input.commentId,
      contentSlug: input.contentSlug,
      locale: input.locale,
      authorType: input.authorType,
      authorName: input.authorName,
      body: input.body,
      ...(input.contextSummary !== undefined ? { contextSummary: input.contextSummary } : {}),
      createdAt: input.createdAt,
    };

    try {
      const rawJson = await postJsonWithTimeout({
        url: this.endpointUrl,
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": input.jobId,
        },
        body: requestPayload,
        timeoutMs: this.timeoutMs,
        fetchImpl: this.fetchImpl,
        provider: this.id,
        providerVersion: this.version,
        secrets: [this.token],
        httpErrorLabel: "ADK moderation",
      });

      const validated = ModerationResultSchema.safeParse(rawJson);
      if (!validated.success) {
        throw new ModerationProviderError(
          this.id,
          `Invalid ADK moderation response schema: ${validated.error.issues[0]?.message ?? "schema mismatch"}`,
          { providerVersion: this.version },
        );
      }

      return applyConfidenceGuard(validated.data);
    } catch (err) {
      if (err instanceof ModerationProviderError) {
        throw err;
      }
      throw new ModerationProviderError(this.id, sanitizeErrorMessage(err, [this.token]), {
        providerVersion: this.version,
        cause: err,
      });
    }
  }
}
