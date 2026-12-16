import {
  type BlogEnv,
  type ModerationProvider as ModerationProviderName,
  requireDatabase,
} from "../db/env";
import { uuidv7 } from "../uuid7";
import { AdkHttpModerationProvider } from "./adk-http";
import { OpenAiCompatibleModerationProvider } from "./openai-compatible";
import { evaluateDeterministicModerationRules } from "./rules";
import {
  applyConfidenceGuard,
  type CommentAuthorType,
  type CommentContentType,
  type CommentLocale,
  DEFAULT_STALE_QUEUED_THRESHOLD_MS,
  MODERATION_DECISIONS,
  type ModerationDecision,
  type ModerationInput,
  type ModerationProvider,
  ModerationProviderError,
  type ModerationResult,
  sanitizeErrorMessage,
} from "./types";
import { WorkersAiModerationProvider } from "./workers-ai";

export interface ModerationProviderDeps {
  fetch?: typeof fetch;
  timeoutMs?: number;
  openaiModel?: string;
  workersAiModel?: string;
}

export type ModerationCommentInput = {
  id: string;
  contentSlug: string;
  contentType?: CommentContentType;
  locale: CommentLocale;
  authorType: CommentAuthorType;
  authorRole?: "reader" | "owner";
  authorName: string;
  contextSummary?: string;
  createdAt: string;
} & ({ body: string; bodyMarkdown?: string } | { body?: string; bodyMarkdown: string });

export type CommentStatus = "pending" | "approved" | "rejected" | "deleted";
export type CommentModerationState =
  | "queued"
  | "ai_approved"
  | "ai_rejected"
  | "need_human"
  | "degraded_pending"
  | "human_approved"
  | "human_rejected"
  | "human_deleted";

export interface ModerationHumanNotification {
  commentId: string;
  contentSlug: string;
  locale: CommentLocale;
  authorType: CommentAuthorType;
  authorName: string;
  body: string;
  createdAt: string;
  moderationState: "need_human" | "degraded_pending";
  reason: string;
  confidence: number | null;
  jobId?: string;
  source: "ai_pipeline" | "orphan_rescue";
}

export interface RunModerationPipelineOptions {
  provider?: ModerationProvider;
  providerDeps?: ModerationProviderDeps;
  now?: () => Date;
  generateId?: () => string;
  onNotifyHuman?: (notification: ModerationHumanNotification) => Promise<void> | void;
}

export interface ModerationPipelineOutcome {
  jobId: string;
  commentId: string;
  provider: ModerationProviderName;
  providerVersion: string;
  decision: ModerationDecision | "ERROR";
  applied: boolean;
  skippedDueToHumanOverride: boolean;
  status: CommentStatus | null;
  moderationState: CommentModerationState | null;
  notified: boolean;
  errorMessage: string | null;
  notificationError?: string;
}

export interface RescueStaleQueuedOptions {
  staleAfterMs?: number;
  limit?: number;
  now?: () => Date;
  generateId?: () => string;
  onNotifyHuman?: (notification: ModerationHumanNotification) => Promise<void> | void;
}

export interface RescueStaleQueuedResult {
  cutoffIso: string;
  scannedCount: number;
  rescuedCount: number;
  skippedCount: number;
  rescuedCommentIds: string[];
}

interface StaleQueuedCommentRow {
  id: string;
  content_slug: string;
  content_type: CommentContentType;
  locale: CommentLocale;
  author_type: CommentAuthorType;
  author_name: string;
  body_markdown: string;
  created_at: string;
}

const VALID_PROVIDER_NAMES = new Set<ModerationProviderName>([
  "openai_compatible",
  "cloud_llm",
  "workers_ai",
  "adk_http",
]);

function resolveConfiguredProviderName(env: BlogEnv): ModerationProviderName {
  const configured = env.MODERATION_PROVIDER?.trim() as ModerationProviderName | undefined;
  if (!configured) {
    return "openai_compatible";
  }
  return VALID_PROVIDER_NAMES.has(configured) ? configured : "openai_compatible";
}

function resolveTargetCommentState(decision: ModerationDecision | "ERROR"): {
  status: CommentStatus;
  moderationState: CommentModerationState;
} {
  switch (decision) {
    case "APPROVE":
      return { status: "approved", moderationState: "ai_approved" };
    case "REJECT":
      return { status: "rejected", moderationState: "ai_rejected" };
    case "NEED_HUMAN":
      return { status: "pending", moderationState: "need_human" };
    case "ERROR":
      return { status: "pending", moderationState: "degraded_pending" };
  }
}

function collectEnvSecrets(env: BlogEnv): Array<string | undefined> {
  return [
    env.OPENAI_MODERATION_API_KEY,
    env.OPENAI_COMPATIBLE_API_KEY,
    env.ADK_MODERATION_TOKEN,
    env.RESEND_API_KEY,
    env.OPS_MODERATION_API_KEY,
    env.EMAIL_ACTION_SECRET,
    env.GITHUB_TOKEN,
    env.TURNSTILE_SECRET_KEY,
  ];
}

function validateDecisionValue(
  result: ModerationResult,
  providerId: ModerationProviderName,
): ModerationResult {
  if (!MODERATION_DECISIONS.includes(result.decision)) {
    throw new ModerationProviderError(
      providerId,
      `Unsupported moderation decision "${String(result.decision)}"`,
      { providerVersion: result.providerVersion },
    );
  }
  return applyConfidenceGuard(result);
}

/**
 * Instantiate the active `ModerationProvider` from Worker environment bindings.
 * Defaults to `MODERATION_PROVIDER=openai_compatible` per owner baseline decision.
 */
export function createModerationProvider(
  env: BlogEnv,
  deps: ModerationProviderDeps = {},
): ModerationProvider {
  const rawProvider = env.MODERATION_PROVIDER?.trim();
  const selected = rawProvider || "openai_compatible";

  switch (selected) {
    case "openai_compatible":
      return new OpenAiCompatibleModerationProvider(env, {
        fetch: deps.fetch,
        timeoutMs: deps.timeoutMs,
        model: deps.openaiModel,
      });

    case "adk_http":
      return new AdkHttpModerationProvider(env, {
        fetch: deps.fetch,
        timeoutMs: deps.timeoutMs,
      });

    case "workers_ai":
      return new WorkersAiModerationProvider(env, {
        timeoutMs: deps.timeoutMs,
        model: deps.workersAiModel,
      });

    case "cloud_llm": {
      const llmMode = env.LLM_PROVIDER_MODE?.trim();
      if (llmMode === "workers_ai") {
        return new WorkersAiModerationProvider(env, {
          timeoutMs: deps.timeoutMs,
          model: deps.workersAiModel,
        });
      }
      if (llmMode === "openai_compatible") {
        return new OpenAiCompatibleModerationProvider(env, {
          fetch: deps.fetch,
          timeoutMs: deps.timeoutMs,
          model: deps.openaiModel,
        });
      }
      if (
        env.OPENAI_MODERATION_BASE_URL?.trim() ||
        env.OPENAI_COMPATIBLE_BASE_URL?.trim() ||
        !env.AI
      ) {
        return new OpenAiCompatibleModerationProvider(env, {
          fetch: deps.fetch,
          timeoutMs: deps.timeoutMs,
          model: deps.openaiModel,
        });
      }
      return new WorkersAiModerationProvider(env, {
        timeoutMs: deps.timeoutMs,
        model: deps.workersAiModel,
      });
    }

    default:
      throw new ModerationProviderError(
        "openai_compatible",
        `Unsupported MODERATION_PROVIDER "${selected}".`,
      );
  }
}

async function dispatchHumanNotification(
  onNotifyHuman: RunModerationPipelineOptions["onNotifyHuman"],
  notification: ModerationHumanNotification,
  secrets: ReadonlyArray<string | undefined>,
): Promise<{ notified: boolean; notificationError?: string }> {
  if (!onNotifyHuman) {
    return { notified: false };
  }
  try {
    await onNotifyHuman(notification);
    return { notified: true };
  } catch (err) {
    return {
      notified: false,
      notificationError: sanitizeErrorMessage(err, secrets),
    };
  }
}

/**
 * Execute the 7x24 async AI/ADK moderation pipeline for a newly persisted comment:
 * 1. Invoke configured `ModerationProvider` (with Prompt Injection isolation + 8s timeout + confidence guard).
 * 2. Always persist a UUID v7 `moderation_jobs` record (with secret-redacted `error_message` on fail-closed errors).
 * 3. Perform optimistic-lock CAS `UPDATE comments ... WHERE id = ? AND status = 'pending' AND moderation_state = 'queued'`.
 * 4. If `changes === 0` (human already decided), never overwrite `comments`; record `ai_decision_skipped_human_override`.
 * 5. Trigger `onNotifyHuman` on `need_human` or `degraded_pending` when CAS succeeds.
 */
export async function runModerationPipeline(
  comment: ModerationCommentInput,
  env: BlogEnv,
  options: RunModerationPipelineOptions = {},
): Promise<ModerationPipelineOutcome> {
  const db = requireDatabase(env);
  const nowFn = options.now ?? (() => new Date());
  const generateId = options.generateId ?? uuidv7;
  const secrets = collectEnvSecrets(env);

  const jobId = generateId();
  const startedAtMs = Date.now();
  const commentBody = comment.body ?? comment.bodyMarkdown ?? "";

  const moderationInput: ModerationInput = {
    jobId,
    commentId: comment.id,
    contentSlug: comment.contentSlug,
    contentType: comment.contentType,
    locale: comment.locale,
    authorType: comment.authorType,
    authorName: comment.authorName,
    body: commentBody,
    contextSummary: comment.contextSummary,
    createdAt: comment.createdAt,
  };

  let providerId: ModerationProviderName = resolveConfiguredProviderName(env);
  let providerVersion = `${providerId}:v1`;
  let moderated: ModerationResult | null = null;
  let errorMessage: string | null = null;

  try {
    const deterministicResult = evaluateDeterministicModerationRules({
      ...moderationInput,
      authorRole: comment.authorRole,
    });
    if (deterministicResult) {
      moderated = validateDecisionValue(deterministicResult, providerId);
      providerVersion = deterministicResult.providerVersion;
    } else {
      const provider = options.provider ?? createModerationProvider(env, options.providerDeps);
      providerId = provider.id;
      providerVersion = provider.version;
      const rawResult = await provider.moderate(moderationInput);
      moderated = validateDecisionValue(rawResult, provider.id);
      providerVersion = moderated.providerVersion || providerVersion;
    }
  } catch (err) {
    if (err instanceof ModerationProviderError) {
      providerId = err.provider;
      providerVersion = err.providerVersion;
    }
    errorMessage = sanitizeErrorMessage(err, secrets);
  }

  const completedAt = nowFn();
  const completedAtIso = completedAt.toISOString();
  const latencyMs = Math.max(0, Math.round(Date.now() - startedAtMs));

  const jobDecision: ModerationDecision | "ERROR" = moderated ? moderated.decision : "ERROR";
  const { status: targetStatus, moderationState: targetModerationState } =
    resolveTargetCommentState(jobDecision);

  await db
    .prepare(
      `INSERT INTO moderation_jobs (
        id, comment_id, provider, provider_version, decision,
        confidence, categories_json, reason, latency_ms, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      jobId,
      comment.id,
      providerId,
      providerVersion,
      jobDecision,
      moderated ? moderated.confidence : null,
      moderated ? JSON.stringify(moderated.categories) : null,
      moderated ? moderated.reason : null,
      latencyMs,
      errorMessage,
      completedAtIso,
    )
    .run();

  const updateRes = await db
    .prepare(
      `UPDATE comments
       SET status = ?, moderation_state = ?, updated_at = ?
       WHERE id = ? AND status = 'pending' AND moderation_state = 'queued'`,
    )
    .bind(targetStatus, targetModerationState, completedAtIso, comment.id)
    .run();

  const changes = Number(updateRes.meta?.changes ?? 0);

  if (changes === 0) {
    await db
      .prepare(
        `INSERT INTO audit_logs (
          id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at
        ) VALUES (?, 'ai_moderator', ?, 'ai_decision_skipped_human_override', 'comment', ?, ?, ?)`,
      )
      .bind(
        generateId(),
        providerVersion,
        comment.id,
        JSON.stringify({
          jobId,
          provider: providerId,
          attemptedDecision: jobDecision,
          attemptedStatus: targetStatus,
          attemptedModerationState: targetModerationState,
        }),
        completedAtIso,
      )
      .run();

    return {
      jobId,
      commentId: comment.id,
      provider: providerId,
      providerVersion,
      decision: jobDecision,
      applied: false,
      skippedDueToHumanOverride: true,
      status: null,
      moderationState: null,
      notified: false,
      errorMessage,
    };
  }

  const auditAction =
    jobDecision === "ERROR" ? "ai_moderation_degraded" : "ai_moderation_completed";
  await db
    .prepare(
      `INSERT INTO audit_logs (
        id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at
      ) VALUES (?, 'ai_moderator', ?, ?, 'comment', ?, ?, ?)`,
    )
    .bind(
      generateId(),
      providerVersion,
      auditAction,
      comment.id,
      JSON.stringify({
        jobId,
        provider: providerId,
        decision: jobDecision,
        confidence: moderated ? moderated.confidence : null,
        status: targetStatus,
        moderationState: targetModerationState,
      }),
      completedAtIso,
    )
    .run();

  let notified = false;
  let notificationError: string | undefined;

  if (targetModerationState === "need_human" || targetModerationState === "degraded_pending") {
    const notifyOutcome = await dispatchHumanNotification(
      options.onNotifyHuman,
      {
        commentId: comment.id,
        contentSlug: comment.contentSlug,
        locale: comment.locale,
        authorType: comment.authorType,
        authorName: comment.authorName,
        body: commentBody,
        createdAt: comment.createdAt,
        moderationState: targetModerationState,
        reason: moderated ? moderated.reason : (errorMessage ?? "Moderation failed closed."),
        confidence: moderated ? moderated.confidence : null,
        jobId,
        source: "ai_pipeline",
      },
      secrets,
    );
    notified = notifyOutcome.notified;
    notificationError = notifyOutcome.notificationError;
  }

  return {
    jobId,
    commentId: comment.id,
    provider: providerId,
    providerVersion,
    decision: jobDecision,
    applied: true,
    skippedDueToHumanOverride: false,
    status: targetStatus,
    moderationState: targetModerationState,
    notified,
    errorMessage,
    ...(notificationError ? { notificationError } : {}),
  };
}

/**
 * Pure database-driven helper for the every-15-minute Cron trigger:
 * rescues comments stuck in `status = 'pending' AND moderation_state = 'queued'`
 * past `staleAfterMs` (default 5 minutes) into `degraded_pending` via CAS,
 * writing `orphan_queued_rescued` audit logs and invoking `onNotifyHuman` ONLY when `changes === 1`.
 */
export async function rescueStaleQueuedComments(
  env: BlogEnv,
  options: RescueStaleQueuedOptions = {},
): Promise<RescueStaleQueuedResult> {
  const db = requireDatabase(env);
  const now = (options.now ?? (() => new Date()))();
  const staleAfterMs =
    options.staleAfterMs !== undefined &&
    Number.isFinite(options.staleAfterMs) &&
    options.staleAfterMs >= 0
      ? options.staleAfterMs
      : DEFAULT_STALE_QUEUED_THRESHOLD_MS;
  const rawLimit =
    options.limit !== undefined && Number.isFinite(options.limit) ? options.limit : 100;
  const limit = Math.max(1, Math.min(500, Math.trunc(rawLimit)));
  const generateId = options.generateId ?? uuidv7;
  const secrets = collectEnvSecrets(env);

  const cutoffIso = new Date(now.getTime() - staleAfterMs).toISOString();
  const nowIso = now.toISOString();

  const queryRes = await db
    .prepare(
      `SELECT id, content_slug, content_type, locale, author_type, author_name, body_markdown, created_at
       FROM comments
       WHERE status = 'pending' AND moderation_state = 'queued' AND created_at < ?
       ORDER BY created_at ASC
       LIMIT ?`,
    )
    .bind(cutoffIso, limit)
    .all<StaleQueuedCommentRow>();

  const candidates = queryRes.results ?? [];
  const rescuedCommentIds: string[] = [];
  let rescuedCount = 0;
  let skippedCount = 0;

  for (const row of candidates) {
    const updateRes = await db
      .prepare(
        `UPDATE comments
         SET status = 'pending', moderation_state = 'degraded_pending', updated_at = ?
         WHERE id = ? AND status = 'pending' AND moderation_state = 'queued'`,
      )
      .bind(nowIso, row.id)
      .run();

    const changes = Number(updateRes.meta?.changes ?? 0);
    if (changes !== 1) {
      skippedCount += 1;
      continue;
    }

    rescuedCount += 1;
    rescuedCommentIds.push(row.id);

    await db
      .prepare(
        `INSERT INTO audit_logs (
          id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at
        ) VALUES (?, 'system', 'cron_orphan_rescue', 'orphan_queued_rescued', 'comment', ?, ?, ?)`,
      )
      .bind(
        generateId(),
        row.id,
        JSON.stringify({
          cutoffIso,
          createdAt: row.created_at,
        }),
        nowIso,
      )
      .run();

    await dispatchHumanNotification(
      options.onNotifyHuman,
      {
        commentId: row.id,
        contentSlug: row.content_slug,
        locale: row.locale,
        authorType: row.author_type,
        authorName: row.author_name,
        body: row.body_markdown,
        createdAt: row.created_at,
        moderationState: "degraded_pending",
        reason: "Comment remained in queued state past stale threshold and was rescued.",
        confidence: null,
        source: "orphan_rescue",
      },
      secrets,
    );
  }

  return {
    cutoffIso,
    scannedCount: candidates.length,
    rescuedCount,
    skippedCount,
    rescuedCommentIds,
  };
}
