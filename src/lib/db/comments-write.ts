/**
 * D1 comment write operations with domain-isolated idempotency lookup,
 * strict 2-layer reply depth validation, and race-safe `ON CONFLICT DO NOTHING`.
 */

import type { CommentModerationState, CommentStatus } from "../moderation/pipeline";
import type { CommentAuthorType, CommentContentType, CommentLocale } from "../moderation/types";
import { uuidv7 } from "../uuid7";
import { type BlogEnv, requireDatabase } from "./env";

export interface CommentReceipt {
  id: string;
  status: CommentStatus;
  moderationState: CommentModerationState;
}

export interface ParentValidationSuccess {
  ok: true;
}

export interface ParentValidationFailure {
  ok: false;
  code:
    | "parent_not_found"
    | "parent_slug_mismatch"
    | "parent_not_approved"
    | "reply_depth_exceeded";
  message: string;
}

export type ParentValidationResult = ParentValidationSuccess | ParentValidationFailure;

export interface InsertCommentInput {
  contentSlug: string;
  contentType: CommentContentType;
  locale: CommentLocale;
  parentId: string | null;
  userId: string | null;
  authorType: CommentAuthorType;
  authorName: string;
  authorEmailHash: string | null;
  bodyMarkdown: string;
  bodySanitizedHtml: string;
  ipHash: string;
  scopedIdempotencyKey: string;
}

export interface InsertedCommentRecord {
  id: string;
  contentSlug: string;
  contentType: CommentContentType;
  locale: CommentLocale;
  authorType: CommentAuthorType;
  authorName: string;
  bodyMarkdown: string;
  createdAt: string;
}

export type InsertCommentResult =
  | {
      created: true;
      receipt: CommentReceipt;
      comment: InsertedCommentRecord;
    }
  | {
      created: false;
      receipt: CommentReceipt;
    };

export interface CommentWriteOptions {
  now?: () => Date;
  generateId?: () => string;
}

interface IdempotentCommentRow {
  id: string;
  status: CommentStatus;
  moderation_state: CommentModerationState;
}

interface ParentCommentRow {
  id: string;
  content_slug: string;
  parent_id: string | null;
  status: CommentStatus;
  deleted_at: string | null;
}

export function resolveContentTypeFromSlug(slug: string): CommentContentType {
  if (slug.startsWith("weekly/")) {
    return "weekly";
  }
  if (slug.startsWith("products/")) {
    return "products";
  }
  return "essays";
}

/**
 * Look up a previously committed comment by its domain-isolated SHA-256 idempotency key.
 * Returns only the minimal public receipt (`{ id, status, moderationState }`) so internal
 * fields like `ip_hash` or `author_email_hash` are never exposed.
 */
export async function findIdempotentComment(
  env: Pick<BlogEnv, "DB">,
  scopedIdempotencyKey: string,
): Promise<CommentReceipt | null> {
  const db = requireDatabase(env);
  const row = await db
    .prepare(
      `SELECT id, status, moderation_state
       FROM comments
       WHERE idempotency_key = ?
       LIMIT 1`,
    )
    .bind(scopedIdempotencyKey)
    .first<IdempotentCommentRow>();

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    status: row.status,
    moderationState: row.moderation_state,
  };
}

/**
 * Enforce the 2-layer comment tree invariant:
 * the parent must exist, match `contentSlug`, be `approved`, have `deleted_at IS NULL`,
 * and itself be a top-level comment (`parent_id IS NULL`).
 */
export async function validateReplyParent(
  env: Pick<BlogEnv, "DB">,
  contentSlug: string,
  parentId: string,
): Promise<ParentValidationResult> {
  const db = requireDatabase(env);
  const parent = await db
    .prepare(
      `SELECT id, content_slug, parent_id, status, deleted_at
       FROM comments
       WHERE id = ?
       LIMIT 1`,
    )
    .bind(parentId)
    .first<ParentCommentRow>();

  if (!parent || parent.deleted_at !== null) {
    return {
      ok: false,
      code: "parent_not_found",
      message: "Parent comment does not exist.",
    };
  }

  if (parent.content_slug !== contentSlug) {
    return {
      ok: false,
      code: "parent_slug_mismatch",
      message: "Parent comment does not belong to this content slug.",
    };
  }

  if (parent.status !== "approved") {
    return {
      ok: false,
      code: "parent_not_approved",
      message: "Parent comment is not approved for replies.",
    };
  }

  if (parent.parent_id !== null) {
    return {
      ok: false,
      code: "reply_depth_exceeded",
      message: "Replies are limited to 2 levels; cannot reply to a reply.",
    };
  }

  return { ok: true };
}

export async function insertCommentIdempotent(
  env: Pick<BlogEnv, "DB">,
  input: InsertCommentInput,
  options: CommentWriteOptions = {},
): Promise<InsertCommentResult> {
  const db = requireDatabase(env);
  const nowIso = (options.now ?? (() => new Date()))().toISOString();
  const commentId = (options.generateId ?? uuidv7)();

  const insertResult = await db
    .prepare(
      `INSERT INTO comments (
        id,
        content_slug,
        content_type,
        locale,
        parent_id,
        user_id,
        author_type,
        author_name,
        author_email_hash,
        body_markdown,
        body_sanitized_html,
        status,
        moderation_state,
        ip_hash,
        turnstile_verified,
        idempotency_key,
        created_at,
        updated_at,
        deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'queued', ?, 1, ?, ?, ?, NULL)
      ON CONFLICT(idempotency_key) DO NOTHING`,
    )
    .bind(
      commentId,
      input.contentSlug,
      input.contentType,
      input.locale,
      input.parentId,
      input.userId,
      input.authorType,
      input.authorName,
      input.authorEmailHash,
      input.bodyMarkdown,
      input.bodySanitizedHtml,
      input.ipHash,
      input.scopedIdempotencyKey,
      nowIso,
      nowIso,
    )
    .run();

  if ((insertResult.meta?.changes ?? 0) === 0) {
    const existing = await findIdempotentComment(env, input.scopedIdempotencyKey);
    if (!existing) {
      throw new Error("Idempotent conflict occurred but existing comment could not be loaded.");
    }
    return {
      created: false,
      receipt: existing,
    };
  }

  return {
    created: true,
    receipt: {
      id: commentId,
      status: "pending",
      moderationState: "queued",
    },
    comment: {
      id: commentId,
      contentSlug: input.contentSlug,
      contentType: input.contentType,
      locale: input.locale,
      authorType: input.authorType,
      authorName: input.authorName,
      bodyMarkdown: input.bodyMarkdown,
      createdAt: nowIso,
    },
  };
}
