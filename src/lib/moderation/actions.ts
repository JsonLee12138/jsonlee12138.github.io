/**
 * Two-stage email moderation actions (GET read-only inspection + POST claim_id-gated
 * atomic D1 batch execution) and Headless Ops Moderation API business logic.
 */

import { z } from "astro/zod";
import { type BlogEnv, requireDatabase } from "../db/env";
import {
  constantTimeSha256Equal,
  sha256Hex,
  signHmacSha256Base64Url,
  verifyHmacSha256Base64Url,
} from "../security/hmac";
import { uuidv7 } from "../uuid7";
import type { CommentModerationState, CommentStatus } from "./pipeline";
import {
  buildConfirmActionPayload,
  buildEmailActionPayload,
  CONFIRM_SIGNATURE_TTL_MS,
  EMAIL_ACTION_TYPES,
  type EmailModerationActionType,
} from "./resend";
import { DEFAULT_STALE_QUEUED_THRESHOLD_MS } from "./types";

export interface EmailActionQueryInput {
  tid: string;
  commentId: string;
  action: string;
  exp: string;
  nonce: string;
  sig: string;
}

export interface EmailActionPostInput extends EmailActionQueryInput {
  confirmExp: string;
  confirmSig: string;
}

export interface InspectEmailActionSuccess {
  ok: true;
  status: 200;
  payload: {
    tid: string;
    commentId: string;
    action: EmailModerationActionType;
    exp: string;
    nonce: string;
    sig: string;
    confirmExp: string;
    confirmSig: string;
  };
  comment: {
    id: string;
    contentSlug: string;
    authorName: string;
    authorType: string;
    bodyMarkdown: string;
    status: CommentStatus;
    moderationState: CommentModerationState;
  };
}

export interface EmailActionError {
  ok: false;
  status: 403 | 410;
  code:
    | "invalid_request"
    | "invalid_signature"
    | "invalid_confirm_signature"
    | "token_not_found"
    | "invalid_nonce"
    | "expired"
    | "already_used"
    | "revoked"
    | "gone";
  message: string;
}

export type InspectEmailActionResult = InspectEmailActionSuccess | EmailActionError;

export interface ExecuteEmailActionSuccess {
  ok: true;
  status: 200;
  action: EmailModerationActionType;
  tid: string;
  commentId: string;
  claimId: string;
  commentStatus: CommentStatus;
  moderationState: CommentModerationState;
}

export type ExecuteEmailActionResult = ExecuteEmailActionSuccess | EmailActionError;

interface InspectTokenRow {
  id: string;
  comment_id: string;
  action: EmailModerationActionType;
  token_hash: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  content_slug: string;
  author_name: string;
  author_type: string;
  body_markdown: string;
  comment_status: CommentStatus;
  moderation_state: CommentModerationState;
}

export interface ActionOptions {
  now?: () => Date;
  generateId?: () => string;
}

function isEmailActionType(value: string): value is EmailModerationActionType {
  return (EMAIL_ACTION_TYPES as readonly string[]).includes(value);
}

function parseExpirationMs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isSafeInteger(num) || num <= 0) {
      return null;
    }
    return num >= 1e12 ? num : num * 1000;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveTargetStateForAction(
  action: EmailModerationActionType,
  nowIso: string,
): {
  status: CommentStatus;
  moderationState: CommentModerationState;
  deletedAt: string | null;
  emailAuditAction: string;
  opsAuditAction: string;
} {
  switch (action) {
    case "approve":
      return {
        status: "approved",
        moderationState: "human_approved",
        deletedAt: null,
        emailAuditAction: "email_moderation_approved",
        opsAuditAction: "ops_moderation_approved",
      };
    case "reject":
      return {
        status: "rejected",
        moderationState: "human_rejected",
        deletedAt: null,
        emailAuditAction: "email_moderation_rejected",
        opsAuditAction: "ops_moderation_rejected",
      };
    case "delete":
      return {
        status: "deleted",
        moderationState: "human_deleted",
        deletedAt: nowIso,
        emailAuditAction: "email_moderation_deleted",
        opsAuditAction: "ops_moderation_deleted",
      };
  }
}

/**
 * Stage 1 (GET /api/comments/moderation-action):
 * Strictly read-only verification against HMAC signature and D1 token state.
 * Issues a 5-minute `confirmSig` bound to the full payload `tid|commentId|action|exp|nonce|confirmExp`.
 */
export async function inspectEmailModerationAction(
  input: Partial<EmailActionQueryInput>,
  env: BlogEnv,
  options: ActionOptions = {},
): Promise<InspectEmailActionResult> {
  const db = requireDatabase(env);
  const secret = env.EMAIL_ACTION_SECRET?.trim();
  const tid = input.tid?.trim() ?? "";
  const commentId = input.commentId?.trim() ?? "";
  const actionRaw = input.action?.trim() ?? "";
  const exp = input.exp?.trim() ?? "";
  const nonce = input.nonce?.trim() ?? "";
  const sig = input.sig?.trim() ?? "";

  if (!tid || !commentId || !exp || !nonce || !sig || !isEmailActionType(actionRaw)) {
    return {
      ok: false,
      status: 403,
      code: "invalid_request",
      message: "Missing or malformed moderation action parameters.",
    };
  }

  if (!secret) {
    return {
      ok: false,
      status: 403,
      code: "invalid_signature",
      message: "Moderation signature verification is unavailable.",
    };
  }

  const sigValid = await verifyHmacSha256Base64Url(
    secret,
    buildEmailActionPayload({ tid, commentId, action: actionRaw, exp, nonce }),
    sig,
  );
  if (!sigValid) {
    return {
      ok: false,
      status: 403,
      code: "invalid_signature",
      message: "Invalid moderation action signature.",
    };
  }

  const expMs = parseExpirationMs(exp);
  if (expMs === null) {
    return {
      ok: false,
      status: 403,
      code: "invalid_request",
      message: "Invalid expiration timestamp.",
    };
  }

  const now = (options.now ?? (() => new Date()))();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (expMs <= nowMs) {
    return {
      ok: false,
      status: 410,
      code: "expired",
      message: "This moderation action link has expired.",
    };
  }

  const row = await db
    .prepare(
      `SELECT
         t.id,
         t.comment_id,
         t.action,
         t.token_hash,
         t.expires_at,
         t.used_at,
         t.revoked_at,
         c.content_slug,
         c.author_name,
         c.author_type,
         c.body_markdown,
         c.status AS comment_status,
         c.moderation_state
       FROM moderation_action_tokens t
       INNER JOIN comments c ON c.id = t.comment_id
       WHERE t.id = ? AND t.comment_id = ? AND t.action = ?
       LIMIT 1`,
    )
    .bind(tid, commentId, actionRaw)
    .first<InspectTokenRow>();

  if (!row) {
    return {
      ok: false,
      status: 403,
      code: "token_not_found",
      message: "Moderation action token was not found.",
    };
  }

  const nonceHash = await sha256Hex(nonce);
  const nonceValid = await constantTimeSha256Equal(row.token_hash, nonceHash);
  if (!nonceValid) {
    return {
      ok: false,
      status: 403,
      code: "invalid_nonce",
      message: "Invalid moderation action token nonce.",
    };
  }

  if (row.used_at !== null) {
    return {
      ok: false,
      status: 410,
      code: "already_used",
      message: "This moderation action has already been executed.",
    };
  }

  if (row.revoked_at !== null) {
    return {
      ok: false,
      status: 410,
      code: "revoked",
      message: "This moderation action link was revoked by another decision.",
    };
  }

  if (row.expires_at <= nowIso) {
    return {
      ok: false,
      status: 410,
      code: "expired",
      message: "This moderation action link has expired.",
    };
  }

  const siblingUsed = await db
    .prepare(
      `SELECT id FROM moderation_action_tokens
       WHERE comment_id = ? AND used_at IS NOT NULL
       LIMIT 1`,
    )
    .bind(commentId)
    .first<{ id: string }>();

  if (siblingUsed) {
    return {
      ok: false,
      status: 410,
      code: "already_used",
      message: "Another moderation action for this comment has already been executed.",
    };
  }

  const confirmExp = String(nowMs + CONFIRM_SIGNATURE_TTL_MS);
  const confirmSig = await signHmacSha256Base64Url(
    secret,
    buildConfirmActionPayload({
      tid,
      commentId,
      action: actionRaw,
      exp,
      nonce,
      confirmExp,
    }),
  );

  return {
    ok: true,
    status: 200,
    payload: {
      tid,
      commentId,
      action: actionRaw,
      exp,
      nonce,
      sig,
      confirmExp,
      confirmSig,
    },
    comment: {
      id: row.comment_id,
      contentSlug: row.content_slug,
      authorName: row.author_name,
      authorType: row.author_type,
      bodyMarkdown: row.body_markdown,
      status: row.comment_status,
      moderationState: row.moderation_state,
    },
  };
}

/**
 * Stage 2 (POST /api/comments/moderation-action):
 * Verifies both `sig` and full-payload `confirmSig`, then executes the 4-statement
 * `claim_id`-gated atomic D1 `batch()` per `docs/ARCHITECTURE.md` §5.4.
 */
export async function executeEmailModerationAction(
  input: Partial<EmailActionPostInput>,
  env: BlogEnv,
  options: ActionOptions = {},
): Promise<ExecuteEmailActionResult> {
  const db = requireDatabase(env);
  const secret = env.EMAIL_ACTION_SECRET?.trim();
  const tid = input.tid?.trim() ?? "";
  const commentId = input.commentId?.trim() ?? "";
  const actionRaw = input.action?.trim() ?? "";
  const exp = input.exp?.trim() ?? "";
  const nonce = input.nonce?.trim() ?? "";
  const sig = input.sig?.trim() ?? "";
  const confirmExp = input.confirmExp?.trim() ?? "";
  const confirmSig = input.confirmSig?.trim() ?? "";

  if (
    !tid ||
    !commentId ||
    !exp ||
    !nonce ||
    !sig ||
    !confirmExp ||
    !confirmSig ||
    !isEmailActionType(actionRaw)
  ) {
    return {
      ok: false,
      status: 403,
      code: "invalid_request",
      message: "Missing or malformed moderation confirmation parameters.",
    };
  }

  if (!secret) {
    return {
      ok: false,
      status: 403,
      code: "invalid_signature",
      message: "Moderation signature verification is unavailable.",
    };
  }

  const [sigValid, confirmSigValid] = await Promise.all([
    verifyHmacSha256Base64Url(
      secret,
      buildEmailActionPayload({ tid, commentId, action: actionRaw, exp, nonce }),
      sig,
    ),
    verifyHmacSha256Base64Url(
      secret,
      buildConfirmActionPayload({ tid, commentId, action: actionRaw, exp, nonce, confirmExp }),
      confirmSig,
    ),
  ]);

  if (!sigValid) {
    return {
      ok: false,
      status: 403,
      code: "invalid_signature",
      message: "Invalid moderation action signature.",
    };
  }

  if (!confirmSigValid) {
    return {
      ok: false,
      status: 403,
      code: "invalid_confirm_signature",
      message: "Invalid or tampered confirmation signature.",
    };
  }

  const expMs = parseExpirationMs(exp);
  const confirmExpMs = parseExpirationMs(confirmExp);
  if (expMs === null || confirmExpMs === null) {
    return {
      ok: false,
      status: 403,
      code: "invalid_request",
      message: "Invalid expiration timestamp.",
    };
  }

  const now = (options.now ?? (() => new Date()))();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  if (expMs <= nowMs || confirmExpMs <= nowMs) {
    return {
      ok: false,
      status: 410,
      code: "expired",
      message: "Confirmation window or action token has expired.",
    };
  }

  const generateId = options.generateId ?? uuidv7;
  const claimId = generateId();
  const auditId = generateId();
  const tokenHash = await sha256Hex(nonce);
  const target = resolveTargetStateForAction(actionRaw, nowIso);
  const actorRef = env.OWNER_EMAIL?.trim() || "owner_email";
  const metadataJson = JSON.stringify({
    tokenId: tid,
    claimId,
    action: actionRaw,
  });

  const batchResults = await db.batch([
    // 1. Atomically claim token only if unused, unrevoked, unexpired, and no sibling used
    db
      .prepare(
        `UPDATE moderation_action_tokens
         SET used_at = ?, claim_id = ?
         WHERE id = ?
           AND comment_id = ?
           AND action = ?
           AND token_hash = ?
           AND used_at IS NULL
           AND revoked_at IS NULL
           AND expires_at > ?
           AND NOT EXISTS (
             SELECT 1 FROM moderation_action_tokens t2
             WHERE t2.comment_id = ? AND t2.used_at IS NOT NULL
           )`,
      )
      .bind(nowIso, claimId, tid, commentId, actionRaw, tokenHash, nowIso, commentId),

    // 2. Revoke sibling tokens ONLY if this request's claim_id won step 1
    db
      .prepare(
        `UPDATE moderation_action_tokens
         SET revoked_at = ?
         WHERE comment_id = ?
           AND id != ?
           AND used_at IS NULL
           AND revoked_at IS NULL
           AND EXISTS (
             SELECT 1 FROM moderation_action_tokens t_win
             WHERE t_win.id = ? AND t_win.comment_id = ? AND t_win.claim_id = ?
           )`,
      )
      .bind(nowIso, commentId, tid, tid, commentId, claimId),

    // 3. Update comment ONLY if this request's claim_id won step 1
    db
      .prepare(
        `UPDATE comments
         SET status = ?, moderation_state = ?, updated_at = ?, deleted_at = ?
         WHERE id = ?
           AND EXISTS (
             SELECT 1 FROM moderation_action_tokens t_win
             WHERE t_win.id = ? AND t_win.comment_id = ? AND t_win.claim_id = ?
           )`,
      )
      .bind(
        target.status,
        target.moderationState,
        nowIso,
        target.deletedAt,
        commentId,
        tid,
        commentId,
        claimId,
      ),

    // 4. Insert audit log ONLY if this request's claim_id won step 1
    db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at
         )
         SELECT ?, 'owner_email', ?, ?, 'comment', ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM moderation_action_tokens t_win
           WHERE t_win.id = ? AND t_win.comment_id = ? AND t_win.claim_id = ?
         )`,
      )
      .bind(
        auditId,
        actorRef,
        target.emailAuditAction,
        commentId,
        metadataJson,
        nowIso,
        tid,
        commentId,
        claimId,
      ),
  ]);

  const claimChanges = Number(batchResults[0]?.meta?.changes ?? 0);
  if (claimChanges !== 1) {
    return {
      ok: false,
      status: 410,
      code: "gone",
      message: "This moderation action link has already been used, revoked, or expired.",
    };
  }

  return {
    ok: true,
    status: 200,
    action: actionRaw,
    tid,
    commentId,
    claimId,
    commentStatus: target.status,
    moderationState: target.moderationState,
  };
}

/**
 * Constant-time SHA-256 Bearer authentication for `/api/ops/moderation/*`.
 * Strictly rejects Cookie-based auth (zero Cookie fallback).
 */
export async function verifyOpsBearerAuth(
  request: Request,
  env: Pick<BlogEnv, "OPS_MODERATION_API_KEY">,
): Promise<{ ok: true; actorRef: string } | { ok: false; status: 401; error: string }> {
  const configuredKey = env.OPS_MODERATION_API_KEY?.trim();
  const authHeader = request.headers.get("Authorization");
  if (!configuredKey || !authHeader) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const providedToken = match[1];
  const valid = await constantTimeSha256Equal(providedToken, configuredKey);
  if (!valid) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true, actorRef: "ops_bot:bearer" };
}

export interface PendingModerationItem {
  id: string;
  contentSlug: string;
  contentType: string;
  locale: string;
  parentId: string | null;
  authorType: string;
  authorName: string;
  bodyMarkdown: string;
  status: CommentStatus;
  moderationState: CommentModerationState;
  isStaleQueued: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListPendingOptions {
  limit?: number;
  offset?: number;
  state?: "queued" | "need_human" | "degraded_pending";
  staleAfterMs?: number;
  now?: () => Date;
}

interface PendingRow {
  id: string;
  content_slug: string;
  content_type: string;
  locale: string;
  parent_id: string | null;
  author_type: string;
  author_name: string;
  body_markdown: string;
  status: CommentStatus;
  moderation_state: CommentModerationState;
  created_at: string;
  updated_at: string;
}

/**
 * Strictly read-only listing of pending moderation comments with `isStaleQueued` annotation.
 */
export async function listPendingModerationComments(
  env: BlogEnv,
  options: ListPendingOptions = {},
): Promise<{
  items: PendingModerationItem[];
  totalPending: number;
  staleQueuedCount: number;
  cutoffIso: string;
}> {
  const db = requireDatabase(env);
  const now = (options.now ?? (() => new Date()))();
  const staleAfterMs =
    options.staleAfterMs !== undefined &&
    Number.isFinite(options.staleAfterMs) &&
    options.staleAfterMs >= 0
      ? options.staleAfterMs
      : DEFAULT_STALE_QUEUED_THRESHOLD_MS;
  const cutoffIso = new Date(now.getTime() - staleAfterMs).toISOString();
  const limit = Math.max(1, Math.min(100, Math.trunc(options.limit ?? 50)));
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));

  const stateFilter = options.state;
  const whereClause = stateFilter
    ? "WHERE status = 'pending' AND deleted_at IS NULL AND moderation_state = ?"
    : "WHERE status = 'pending' AND deleted_at IS NULL";
  const filterBinds = stateFilter ? [stateFilter] : [];

  const rowsRes = await db
    .prepare(
      `SELECT
         id, content_slug, content_type, locale, parent_id,
         author_type, author_name, body_markdown, status, moderation_state,
         created_at, updated_at
       FROM comments
       ${whereClause}
       ORDER BY created_at ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...filterBinds, limit, offset)
    .all<PendingRow>();

  const countRow = await db
    .prepare(
      `SELECT
         COUNT(*) AS total_pending,
         COALESCE(SUM(CASE WHEN moderation_state = 'queued' AND created_at < ? THEN 1 ELSE 0 END), 0) AS stale_queued_count
       FROM comments
       ${whereClause}`,
    )
    .bind(cutoffIso, ...filterBinds)
    .first<{ total_pending: number; stale_queued_count: number }>();

  const items: PendingModerationItem[] = (rowsRes.results ?? []).map((row) => ({
    id: row.id,
    contentSlug: row.content_slug,
    contentType: row.content_type,
    locale: row.locale,
    parentId: row.parent_id,
    authorType: row.author_type,
    authorName: row.author_name,
    bodyMarkdown: row.body_markdown,
    status: row.status,
    moderationState: row.moderation_state,
    isStaleQueued: row.moderation_state === "queued" && row.created_at < cutoffIso,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  return {
    items,
    totalPending: Number(countRow?.total_pending ?? 0),
    staleQueuedCount: Number(countRow?.stale_queued_count ?? 0),
    cutoffIso,
  };
}

export async function getModerationCommentDetail(
  commentId: string,
  env: BlogEnv,
): Promise<
  | {
      ok: true;
      comment: Record<string, unknown>;
      jobs: Record<string, unknown>[];
      auditLogs: Record<string, unknown>[];
      actionTokens: Record<string, unknown>[];
    }
  | { ok: false; status: 404; error: string }
> {
  const db = requireDatabase(env);
  const comment = await db
    .prepare(
      `SELECT
         id, content_slug, content_type, locale, parent_id, user_id,
         author_type, author_name, body_markdown, body_sanitized_html,
         status, moderation_state, turnstile_verified, created_at, updated_at, deleted_at
       FROM comments
       WHERE id = ?
       LIMIT 1`,
    )
    .bind(commentId)
    .first<Record<string, unknown>>();

  if (!comment) {
    return { ok: false, status: 404, error: "Comment not found." };
  }

  const [jobsRes, auditRes, tokensRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, comment_id, provider, provider_version, decision, confidence, categories_json, reason, latency_ms, error_message, created_at
         FROM moderation_jobs
         WHERE comment_id = ?
         ORDER BY created_at DESC`,
      )
      .bind(commentId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at
         FROM audit_logs
         WHERE target_type = 'comment' AND target_id = ?
         ORDER BY created_at DESC`,
      )
      .bind(commentId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, action, claim_id, expires_at, used_at, revoked_at, created_at
         FROM moderation_action_tokens
         WHERE comment_id = ?
         ORDER BY created_at DESC`,
      )
      .bind(commentId)
      .all<Record<string, unknown>>(),
  ]);

  return {
    ok: true,
    comment,
    jobs: jobsRes.results ?? [],
    auditLogs: auditRes.results ?? [],
    actionTokens: tokensRes.results ?? [],
  };
}

export const OpsDecisionBodySchema = z
  .object({
    action: z.enum(EMAIL_ACTION_TYPES).optional(),
    decision: z.enum(EMAIL_ACTION_TYPES).optional(),
    reason: z.string().trim().max(500).optional(),
    actorRef: z.string().trim().min(1).max(128).optional(),
  })
  .superRefine((val, ctx) => {
    if (!val.action && !val.decision) {
      ctx.addIssue({
        code: "custom",
        message: "Either `action` or `decision` ('approve' | 'reject' | 'delete') is required.",
      });
    }
    if (val.action && val.decision && val.action !== val.decision) {
      ctx.addIssue({
        code: "custom",
        message: "`action` and `decision` must match when both are provided.",
      });
    }
  })
  .transform((val) => ({
    action: (val.action ?? val.decision) as EmailModerationActionType,
    reason: val.reason,
    actorRef: val.actorRef,
  }));

export type OpsDecisionBody = z.infer<typeof OpsDecisionBodySchema>;

export const OPS_SECURITY_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
  "X-Content-Type-Options": "nosniff",
};

export function opsJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: OPS_SECURITY_HEADERS,
  });
}

export async function authorizeOpsRequest(
  request: Request,
  env: BlogEnv,
): Promise<{ actorRef: string } | Response> {
  const auth = await verifyOpsBearerAuth(request, env);
  if (!auth.ok) {
    return opsJsonResponse({ ok: false, error: auth.error }, 401);
  }
  return { actorRef: auth.actorRef };
}

export async function applyOpsModerationDecision(
  commentId: string,
  body: OpsDecisionBody,
  env: BlogEnv,
  options: ActionOptions & { defaultActorRef?: string } = {},
): Promise<
  | {
      ok: true;
      status: 200;
      commentId: string;
      action: EmailModerationActionType;
      commentStatus: CommentStatus;
      moderationState: CommentModerationState;
      revokedTokenCount: number;
    }
  | { ok: false; status: 404; error: string }
> {
  const db = requireDatabase(env);
  const now = (options.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const generateId = options.generateId ?? uuidv7;
  const target = resolveTargetStateForAction(body.action, nowIso);
  const actorRef = body.actorRef ?? options.defaultActorRef ?? "ops_bot:bearer";
  const auditId = generateId();
  const metadataJson = JSON.stringify({
    action: body.action,
    reason: body.reason ?? null,
    source: "ops_api",
  });

  const batchResults = await db.batch([
    db
      .prepare(
        `UPDATE comments
         SET status = ?, moderation_state = ?, updated_at = ?, deleted_at = ?
         WHERE id = ?`,
      )
      .bind(target.status, target.moderationState, nowIso, target.deletedAt, commentId),

    db
      .prepare(
        `UPDATE moderation_action_tokens
         SET revoked_at = ?
         WHERE comment_id = ? AND used_at IS NULL AND revoked_at IS NULL`,
      )
      .bind(nowIso, commentId),

    db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at
         )
         SELECT ?, 'ops_bot', ?, ?, 'comment', ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM comments WHERE id = ?)`,
      )
      .bind(auditId, actorRef, target.opsAuditAction, commentId, metadataJson, nowIso, commentId),
  ]);

  const updatedRows = Number(batchResults[0]?.meta?.changes ?? 0);
  if (updatedRows !== 1) {
    return { ok: false, status: 404, error: "Comment not found." };
  }

  return {
    ok: true,
    status: 200,
    commentId,
    action: body.action,
    commentStatus: target.status,
    moderationState: target.moderationState,
    revokedTokenCount: Number(batchResults[1]?.meta?.changes ?? 0),
  };
}

export interface ModerationStatsSummary {
  generatedAt: string;
  staleCutoffIso: string;
  totals: {
    totalComments: number;
    pending: number;
    approved: number;
    rejected: number;
    deleted: number;
  };
  pendingBreakdown: {
    queued: number;
    staleQueued: number;
    needHuman: number;
    degradedPending: number;
  };
  last24h: {
    total: number;
    aiApproved: number;
    aiRejected: number;
    humanDecided: number;
  };
  activeEmailTokens: number;
}

interface StatsQueryRow {
  total_comments: number;
  pending_count: number;
  approved_count: number;
  rejected_count: number;
  deleted_count: number;
  queued_count: number;
  stale_queued_count: number;
  need_human_count: number;
  degraded_pending_count: number;
  last_24h_total: number;
  last_24h_ai_approved: number;
  last_24h_ai_rejected: number;
  last_24h_human_decided: number;
}

export async function getModerationStats(
  env: BlogEnv,
  options: { now?: () => Date; staleAfterMs?: number } = {},
): Promise<ModerationStatsSummary> {
  const db = requireDatabase(env);
  const now = (options.now ?? (() => new Date()))();
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_STALE_QUEUED_THRESHOLD_MS;
  const nowIso = now.toISOString();
  const staleCutoffIso = new Date(now.getTime() - staleAfterMs).toISOString();
  const since24hIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const [statsRow, tokenRow] = await Promise.all([
    db
      .prepare(
        `SELECT
           COUNT(*) AS total_comments,
           COALESCE(SUM(CASE WHEN status = 'pending' AND deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS pending_count,
           COALESCE(SUM(CASE WHEN status = 'approved' AND deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS approved_count,
           COALESCE(SUM(CASE WHEN status = 'rejected' AND deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS rejected_count,
           COALESCE(SUM(CASE WHEN status = 'deleted' OR deleted_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS deleted_count,
           COALESCE(SUM(CASE WHEN status = 'pending' AND deleted_at IS NULL AND moderation_state = 'queued' THEN 1 ELSE 0 END), 0) AS queued_count,
           COALESCE(SUM(CASE WHEN status = 'pending' AND deleted_at IS NULL AND moderation_state = 'queued' AND created_at < ? THEN 1 ELSE 0 END), 0) AS stale_queued_count,
           COALESCE(SUM(CASE WHEN status = 'pending' AND deleted_at IS NULL AND moderation_state = 'need_human' THEN 1 ELSE 0 END), 0) AS need_human_count,
           COALESCE(SUM(CASE WHEN status = 'pending' AND deleted_at IS NULL AND moderation_state = 'degraded_pending' THEN 1 ELSE 0 END), 0) AS degraded_pending_count,
           COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS last_24h_total,
           COALESCE(SUM(CASE WHEN created_at >= ? AND moderation_state = 'ai_approved' THEN 1 ELSE 0 END), 0) AS last_24h_ai_approved,
           COALESCE(SUM(CASE WHEN created_at >= ? AND moderation_state = 'ai_rejected' THEN 1 ELSE 0 END), 0) AS last_24h_ai_rejected,
           COALESCE(SUM(CASE WHEN updated_at >= ? AND moderation_state IN ('human_approved', 'human_rejected', 'human_deleted') THEN 1 ELSE 0 END), 0) AS last_24h_human_decided
         FROM comments`,
      )
      .bind(staleCutoffIso, since24hIso, since24hIso, since24hIso, since24hIso)
      .first<StatsQueryRow>(),
    db
      .prepare(
        `SELECT COUNT(*) AS active_tokens
         FROM moderation_action_tokens
         WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
      )
      .bind(nowIso)
      .first<{ active_tokens: number }>(),
  ]);

  return {
    generatedAt: nowIso,
    staleCutoffIso,
    totals: {
      totalComments: Number(statsRow?.total_comments ?? 0),
      pending: Number(statsRow?.pending_count ?? 0),
      approved: Number(statsRow?.approved_count ?? 0),
      rejected: Number(statsRow?.rejected_count ?? 0),
      deleted: Number(statsRow?.deleted_count ?? 0),
    },
    pendingBreakdown: {
      queued: Number(statsRow?.queued_count ?? 0),
      staleQueued: Number(statsRow?.stale_queued_count ?? 0),
      needHuman: Number(statsRow?.need_human_count ?? 0),
      degradedPending: Number(statsRow?.degraded_pending_count ?? 0),
    },
    last24h: {
      total: Number(statsRow?.last_24h_total ?? 0),
      aiApproved: Number(statsRow?.last_24h_ai_approved ?? 0),
      aiRejected: Number(statsRow?.last_24h_ai_rejected ?? 0),
      humanDecided: Number(statsRow?.last_24h_human_decided ?? 0),
    },
    activeEmailTokens: Number(tokenRow?.active_tokens ?? 0),
  };
}
