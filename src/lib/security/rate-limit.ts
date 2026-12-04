/**
 * Atomic fixed-window rate limiter backed by D1 `rate_limit_windows`.
 *
 * Uses ANSI-SQL `ON CONFLICT(bucket_key) DO UPDATE` and explicitly resets
 * `hit_count = 1`, `window_start = excluded.window_start`, and
 * `expires_at = excluded.expires_at` whenever `expires_at <= excluded.window_start`.
 */

import { type BlogEnv, requireDatabase } from "../db/env";
import { uuidv7 } from "../uuid7";

export interface RateLimitConsumeInput {
  bucketKey: string;
  limit: number;
  windowMs: number;
  now?: Date;
  alignToWindow?: boolean;
  generateId?: () => string;
}

export interface RateLimitConsumeResult {
  bucketKey: string;
  hitCount: number;
  limit: number;
  remaining: number;
  windowStart: string;
  expiresAt: string;
  allowed: boolean;
  retryAfterSeconds: number;
}

interface RateLimitReturningRow {
  hit_count: number;
  expires_at: string;
  window_start: string;
}

const RATE_LIMIT_UPSERT_SQL = `
INSERT INTO rate_limit_windows (
  id, bucket_key, window_start, hit_count, expires_at, updated_at
) VALUES (?, ?, ?, 1, ?, ?)
ON CONFLICT(bucket_key) DO UPDATE SET
  hit_count = CASE
    WHEN rate_limit_windows.expires_at <= excluded.window_start THEN 1
    ELSE rate_limit_windows.hit_count + 1
  END,
  window_start = CASE
    WHEN rate_limit_windows.expires_at <= excluded.window_start THEN excluded.window_start
    ELSE rate_limit_windows.window_start
  END,
  expires_at = CASE
    WHEN rate_limit_windows.expires_at <= excluded.window_start THEN excluded.expires_at
    ELSE rate_limit_windows.expires_at
  END,
  updated_at = excluded.updated_at
RETURNING hit_count, expires_at, window_start
`;

export async function consumeRateLimit(
  env: Pick<BlogEnv, "DB">,
  input: RateLimitConsumeInput,
): Promise<RateLimitConsumeResult> {
  const db = requireDatabase(env);
  if (!input.bucketKey || input.bucketKey.trim().length === 0) {
    throw new Error("Rate limit bucketKey must not be empty.");
  }
  if (!Number.isInteger(input.limit) || input.limit < 1) {
    throw new RangeError("Rate limit must be a positive integer.");
  }
  if (!Number.isFinite(input.windowMs) || input.windowMs <= 0) {
    throw new RangeError("Rate limit windowMs must be positive.");
  }

  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const alignToWindow = input.alignToWindow ?? true;
  const generateId = input.generateId ?? uuidv7;

  const windowStartMs = alignToWindow ? Math.floor(nowMs / input.windowMs) * input.windowMs : nowMs;
  const expiresAtMs = windowStartMs + input.windowMs;
  const windowStartIso = new Date(windowStartMs).toISOString();
  const expiresAtIso = new Date(expiresAtMs).toISOString();

  const row = await db
    .prepare(RATE_LIMIT_UPSERT_SQL)
    .bind(generateId(), input.bucketKey, windowStartIso, expiresAtIso, nowIso)
    .first<RateLimitReturningRow>();

  if (!row) {
    throw new Error(`Rate limit upsert returned no row for bucket "${input.bucketKey}".`);
  }

  const hitCount = Number(row.hit_count);
  const expiresAt = String(row.expires_at);
  const windowStart = String(row.window_start);
  const allowed = hitCount <= input.limit;
  const expiresMs = Date.parse(expiresAt);
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(
        1,
        Math.ceil((Number.isFinite(expiresMs) ? expiresMs - nowMs : input.windowMs) / 1000),
      );

  return {
    bucketKey: input.bucketKey,
    hitCount,
    limit: input.limit,
    remaining: Math.max(0, input.limit - hitCount),
    windowStart,
    expiresAt,
    allowed,
    retryAfterSeconds,
  };
}
