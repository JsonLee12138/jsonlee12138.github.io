import {
  fetchGithubDiscussion,
  type CommentAuthorType,
  type CommentSource,
  type GithubDiscussionFetchOptions,
  type UnifiedComment,
  type UnifiedCommentReply,
} from "../github/discussions";
import { sanitizeSafeUrl } from "../security/sanitize";
import { uuidv7 } from "../uuid7";
import type { BlogEnv } from "./env";

export const GITHUB_CACHE_POSITIVE_TTL_MS = 5 * 60 * 1000;
export const GITHUB_CACHE_NEGATIVE_TTL_MS = 10 * 60 * 1000;
export const GITHUB_CACHE_COOLDOWN_MS = 60 * 1000;

const DEGRADED_ETAG_MARKER = "__degraded__";

interface GithubCacheRow {
  id: string;
  content_slug: string;
  discussion_term: string;
  discussion_number: number | null;
  discussion_url: string | null;
  comments_json: string;
  etag: string | null;
  fetched_at: string;
  expires_at: string;
  updated_at: string;
}

export interface GithubCacheInput {
  contentSlug: string;
  discussionTerm?: string;
}

export interface GithubCacheOptions extends GithubDiscussionFetchOptions {
  ctx?: Pick<ExecutionContext, "waitUntil">;
  nowMs?: () => number;
}

export interface CachedGithubDiscussion {
  comments: UnifiedComment[];
  discussionNumber: number | null;
  discussionUrl: string | null;
  githubDegraded: boolean;
}

const inFlightRefreshes = new Map<string, Promise<void>>();
const inFlightColdMisses = new Map<string, Promise<CachedGithubDiscussion>>();

function isValidSource(val: unknown): val is CommentSource {
  return val === "github" || val === "d1";
}

function isValidAuthorType(val: unknown): val is CommentAuthorType {
  return val === "anonymous" || val === "github" || val === "google";
}

function normalizeCachedReply(raw: unknown): UnifiedCommentReply | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id !== "string" ||
    typeof obj.authorName !== "string" ||
    typeof obj.bodyHtml !== "string" ||
    typeof obj.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: obj.id,
    source: isValidSource(obj.source) ? obj.source : "github",
    authorType: isValidAuthorType(obj.authorType) ? obj.authorType : "github",
    authorName: obj.authorName,
    authorAvatarUrl:
      typeof obj.authorAvatarUrl === "string" ? sanitizeSafeUrl(obj.authorAvatarUrl) : null,
    authorUrl: typeof obj.authorUrl === "string" ? sanitizeSafeUrl(obj.authorUrl) : null,
    bodyHtml: obj.bodyHtml,
    viaUrl: typeof obj.viaUrl === "string" ? sanitizeSafeUrl(obj.viaUrl) : null,
    createdAt: obj.createdAt,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : obj.createdAt,
  };
}

function parseCachedComments(rawJson: string): { comments: UnifiedComment[]; corrupted: boolean } {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) {
      return { comments: [], corrupted: true };
    }
    const comments: UnifiedComment[] = [];
    let corrupted = false;

    for (const rawItem of parsed) {
      const base = normalizeCachedReply(rawItem);
      if (!base) {
        corrupted = true;
        continue;
      }
      const rawReplies = (rawItem as Record<string, unknown>).replies;
      const replies: UnifiedCommentReply[] = [];
      if (Array.isArray(rawReplies)) {
        for (const rawReply of rawReplies) {
          const normalizedReply = normalizeCachedReply(rawReply);
          if (normalizedReply) {
            replies.push(normalizedReply);
          } else {
            corrupted = true;
          }
        }
      } else if (rawReplies !== undefined) {
        corrupted = true;
      }

      comments.push({
        ...base,
        replies,
      });
    }

    return { comments, corrupted };
  } catch {
    return { comments: [], corrupted: true };
  }
}

async function upsertCacheSnapshot(
  db: D1Database,
  params: {
    contentSlug: string;
    discussionTerm: string;
    discussionNumber: number | null;
    discussionUrl: string | null;
    comments: UnifiedComment[];
    etag: string | null;
    nowIso: string;
    expiresIso: string;
  },
): Promise<void> {
  const id = uuidv7();
  const commentsJson = JSON.stringify(params.comments);

  await db
    .prepare(
      `INSERT INTO github_discussion_cache (
        id, content_slug, discussion_term, discussion_number, discussion_url,
        comments_json, etag, fetched_at, expires_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (content_slug) DO UPDATE SET
        discussion_term = excluded.discussion_term,
        discussion_number = excluded.discussion_number,
        discussion_url = excluded.discussion_url,
        comments_json = excluded.comments_json,
        etag = excluded.etag,
        fetched_at = excluded.fetched_at,
        expires_at = excluded.expires_at,
        updated_at = excluded.updated_at`,
    )
    .bind(
      id,
      params.contentSlug,
      params.discussionTerm,
      params.discussionNumber,
      params.discussionUrl,
      commentsJson,
      params.etag,
      params.nowIso,
      params.expiresIso,
      params.nowIso,
    )
    .run();
}

async function markCacheRefreshDegraded(
  db: D1Database,
  contentSlug: string,
  nowIso: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE github_discussion_cache
       SET etag = ?, fetched_at = ?, updated_at = ?
       WHERE content_slug = ?`,
    )
    .bind(DEGRADED_ETAG_MARKER, nowIso, nowIso, contentSlug)
    .run();
}

async function persistColdMissFailureCooldown(
  db: D1Database,
  contentSlug: string,
  discussionTerm: string,
  nowIso: string,
): Promise<void> {
  try {
    await upsertCacheSnapshot(db, {
      contentSlug,
      discussionTerm,
      discussionNumber: null,
      discussionUrl: null,
      comments: [],
      etag: DEGRADED_ETAG_MARKER,
      nowIso,
      expiresIso: nowIso,
    });
  } catch {
    // Non-fatal: cold-miss degradation still returns empty list without throwing 500.
  }
}

async function refreshAndPersistDiscussion(
  db: D1Database,
  input: GithubCacheInput,
  discussionTerm: string,
  env: Pick<BlogEnv, "GITHUB_TOKEN" | "GITHUB_REPO">,
  nowMs: () => number,
  fetchOptions: GithubDiscussionFetchOptions,
): Promise<CachedGithubDiscussion> {
  const result = await fetchGithubDiscussion(
    { contentSlug: input.contentSlug, discussionTerm },
    env,
    fetchOptions,
  );
  const currentMs = nowMs();
  const nowIso = new Date(currentMs).toISOString();

  if (!result.ok) {
    await persistColdMissFailureCooldown(db, input.contentSlug, discussionTerm, nowIso);
    return {
      comments: [],
      discussionNumber: null,
      discussionUrl: null,
      githubDegraded: true,
    };
  }

  const ttlMs = result.found ? GITHUB_CACHE_POSITIVE_TTL_MS : GITHUB_CACHE_NEGATIVE_TTL_MS;
  const expiresIso = new Date(currentMs + ttlMs).toISOString();
  const safeEtag = result.etag === DEGRADED_ETAG_MARKER ? null : result.etag;

  await upsertCacheSnapshot(db, {
    contentSlug: input.contentSlug,
    discussionTerm,
    discussionNumber: result.discussionNumber,
    discussionUrl: result.discussionUrl,
    comments: result.comments,
    etag: safeEtag,
    nowIso,
    expiresIso,
  });

  return {
    comments: result.comments,
    discussionNumber: result.discussionNumber,
    discussionUrl: result.discussionUrl,
    githubDegraded: false,
  };
}

function scheduleBackgroundRefresh(
  db: D1Database,
  input: GithubCacheInput,
  discussionTerm: string,
  env: Pick<BlogEnv, "GITHUB_TOKEN" | "GITHUB_REPO">,
  options: GithubCacheOptions,
): void {
  const slugKey = input.contentSlug;
  if (inFlightRefreshes.has(slugKey)) {
    return;
  }

  const nowMs = options.nowMs ?? Date.now;
  const fetchOptions: GithubDiscussionFetchOptions = {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  };

  const task = (async () => {
    try {
      const result = await fetchGithubDiscussion(
        { contentSlug: input.contentSlug, discussionTerm },
        env,
        fetchOptions,
      );
      const currentMs = nowMs();
      const nowIso = new Date(currentMs).toISOString();

      if (!result.ok) {
        await markCacheRefreshDegraded(db, input.contentSlug, nowIso);
        return;
      }

      const ttlMs = result.found ? GITHUB_CACHE_POSITIVE_TTL_MS : GITHUB_CACHE_NEGATIVE_TTL_MS;
      const expiresIso = new Date(currentMs + ttlMs).toISOString();
      const safeEtag = result.etag === DEGRADED_ETAG_MARKER ? null : result.etag;

      await upsertCacheSnapshot(db, {
        contentSlug: input.contentSlug,
        discussionTerm,
        discussionNumber: result.discussionNumber,
        discussionUrl: result.discussionUrl,
        comments: result.comments,
        etag: safeEtag,
        nowIso,
        expiresIso,
      });
    } catch {
      try {
        await markCacheRefreshDegraded(db, input.contentSlug, new Date(nowMs()).toISOString());
      } catch {
        // Never allow background SWR cleanup to propagate an unhandled rejection.
      }
    } finally {
      inFlightRefreshes.delete(slugKey);
    }
  })();

  inFlightRefreshes.set(slugKey, task);
  if (options.ctx?.waitUntil) {
    options.ctx.waitUntil(task);
  }
}

/**
 * Read GitHub Discussions from D1 `github_discussion_cache` with SWR refresh:
 * - Fresh hit: 5m TTL for found discussions, 10m negative TTL when none exists.
 * - Stale hit: serves snapshot immediately and schedules `ctx.waitUntil()` refresh
 *   only when elapsed time since `fetched_at` is `>= 60s`.
 * - Cold miss: single-flight coalesced per `contentSlug`; upstream failure persists
 *   a 60s degraded cooldown record to prevent upstream hammering.
 * - Missing token / GitHub error / timeout: gracefully degrades with snapshot or `[]`
 *   and `githubDegraded: true`, never throwing 500.
 */
export async function getCachedGithubDiscussion(
  db: D1Database,
  input: GithubCacheInput,
  env: Pick<BlogEnv, "GITHUB_TOKEN" | "GITHUB_REPO">,
  options: GithubCacheOptions = {},
): Promise<CachedGithubDiscussion> {
  const nowMs = options.nowMs ?? Date.now;
  const discussionTerm = (input.discussionTerm?.trim() || input.contentSlug).trim();
  const hasToken = Boolean(env.GITHUB_TOKEN?.trim());

  let existing: GithubCacheRow | null = null;
  try {
    existing = await db
      .prepare(
        `SELECT id, content_slug, discussion_term, discussion_number, discussion_url,
                comments_json, etag, fetched_at, expires_at, updated_at
         FROM github_discussion_cache
         WHERE content_slug = ?`,
      )
      .bind(input.contentSlug)
      .first<GithubCacheRow>();
  } catch {
    return {
      comments: [],
      discussionNumber: null,
      discussionUrl: null,
      githubDegraded: true,
    };
  }

  if (existing) {
    const parsed = parseCachedComments(existing.comments_json);
    const wasDegraded = existing.etag === DEGRADED_ETAG_MARKER || parsed.corrupted;
    const currentMs = nowMs();
    const expiresAtMs = Date.parse(existing.expires_at);
    const fetchedAtMs = Date.parse(existing.fetched_at);
    const isExpired =
      Number.isNaN(expiresAtMs) ||
      expiresAtMs <= currentMs ||
      existing.discussion_term !== discussionTerm;
    const cooldownElapsed =
      Number.isNaN(fetchedAtMs) || currentMs - fetchedAtMs >= GITHUB_CACHE_COOLDOWN_MS;

    if (isExpired && cooldownElapsed && hasToken) {
      scheduleBackgroundRefresh(db, input, discussionTerm, env, options);
    }

    return {
      comments: parsed.comments,
      discussionNumber: existing.discussion_number,
      discussionUrl: sanitizeSafeUrl(existing.discussion_url),
      githubDegraded: wasDegraded || !hasToken,
    };
  }

  if (!hasToken) {
    return {
      comments: [],
      discussionNumber: null,
      discussionUrl: null,
      githubDegraded: true,
    };
  }

  const slugKey = input.contentSlug;
  const existingColdMiss = inFlightColdMisses.get(slugKey);
  if (existingColdMiss) {
    return existingColdMiss;
  }

  const coldMissPromise = (async (): Promise<CachedGithubDiscussion> => {
    try {
      return await refreshAndPersistDiscussion(db, input, discussionTerm, env, nowMs, {
        fetchImpl: options.fetchImpl,
        timeoutMs: options.timeoutMs,
      });
    } catch {
      await persistColdMissFailureCooldown(
        db,
        input.contentSlug,
        discussionTerm,
        new Date(nowMs()).toISOString(),
      );
      return {
        comments: [],
        discussionNumber: null,
        discussionUrl: null,
        githubDegraded: true,
      };
    } finally {
      inFlightColdMisses.delete(slugKey);
    }
  })();

  inFlightColdMisses.set(slugKey, coldMissPromise);
  return coldMissPromise;
}
