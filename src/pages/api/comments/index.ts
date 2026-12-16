import type { APIRoute } from "astro";
import { z } from "astro/zod";
import { readUnifiedComments, type CommentsReadResult } from "../../../lib/db/comments-read";
import {
  findIdempotentComment,
  insertCommentIdempotent,
  resolveContentTypeFromSlug,
  validateReplyParent,
} from "../../../lib/db/comments-write";
import { type BlogEnv, resolveWorkerRuntime } from "../../../lib/db/env";
import { isPublishedEntry, resolveEditorialSlug } from "../../../lib/editorial";
import {
  runModerationPipeline,
  type RunModerationPipelineOptions,
} from "../../../lib/moderation/pipeline";
import { type ResendSendOptions, sendModerationAlertEmail } from "../../../lib/moderation/resend";
import { computePresenceIpHash } from "../../../lib/presence/upgrade";
import { detectOsHintFromUserAgent, generateAnonymousName } from "../../../lib/presence/protocol";
import { verifySameOrigin } from "../../../lib/security/csrf";
import { sha256Hex } from "../../../lib/security/hmac";
import { consumeRateLimit } from "../../../lib/security/rate-limit";
import { sanitizeCommentMarkdown, stripControlChars } from "../../../lib/security/sanitize";
import { resolveSessionFromRequest } from "../../../lib/security/session";
import { verifyTurnstileToken } from "../../../lib/security/turnstile";

export const prerender = false;

const VALID_COMMENT_SLUG_RE = /^(?:weekly|essays|products)\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const VISIBLE_ASCII_IDEMPOTENCY_RE = /^[\x21-\x7e]{16,128}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RATE_LIMIT_10M_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_10M_MAX = 5;
const RATE_LIMIT_1H_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_1H_MAX = 15;
const MAX_COMMENT_BODY_CHARS = 2000;
const MAX_AUTHOR_NAME_CHARS = 40;

const NO_STORE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

const commentSubmitSchema = z.object({
  contentSlug: z.string().trim().min(1).max(160),
  locale: z.enum(["en", "zh"]).default("en"),
  body: z.string().min(1).max(10_000),
  authorName: z.string().max(120).optional(),
  parentId: z.string().trim().nullable().optional(),
  turnstileToken: z.string().max(2048).optional().default(""),
});

export function isValidCommentSlug(rawSlug: string | null | undefined): rawSlug is string {
  if (typeof rawSlug !== "string") {
    return false;
  }
  const trimmed = rawSlug.trim();
  if (!trimmed || trimmed.includes("..")) {
    return false;
  }
  return VALID_COMMENT_SLUG_RE.test(trimmed);
}

export function isValidIdempotencyKey(rawKey: string | null | undefined): rawKey is string {
  if (typeof rawKey !== "string") {
    return false;
  }
  return VISIBLE_ASCII_IDEMPOTENCY_RE.test(rawKey);
}

function emptyDegradedResult(): CommentsReadResult {
  return {
    items: [],
    meta: {
      total: 0,
      d1Count: 0,
      githubCount: 0,
      discussionUrl: null,
      githubDegraded: true,
    },
  };
}

function jsonResponse(
  payload: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

export interface ContentCommentTarget {
  exists: boolean;
  discussionTerm: string;
}

export type ContentTargetResolver = (slug: string) => Promise<ContentCommentTarget | null>;

export interface CommentsPostOptions {
  ctx?: Pick<ExecutionContext, "waitUntil">;
  resolveTarget?: ContentTargetResolver;
  now?: () => Date;
  generateId?: () => string;
  turnstileFetch?: typeof fetch;
  turnstileTimeoutMs?: number;
  inlineModerationTimeoutMs?: number;
  moderationOptions?: RunModerationPipelineOptions;
  resendOptions?: ResendSendOptions;
}

let cachedContentTermMapPromise: Promise<Map<string, string> | null> | null = null;

async function loadTrustedContentTermMap(): Promise<Map<string, string> | null> {
  if (cachedContentTermMapPromise) {
    return cachedContentTermMapPromise;
  }

  cachedContentTermMapPromise = (async () => {
    try {
      const { getCollection } = await import("astro:content");
      const [weeklyEntries, essayEntries, productEntries] = await Promise.all([
        getCollection("weekly"),
        getCollection("essays"),
        getCollection("products"),
      ]);

      const map = new Map<string, string>();

      for (const entry of weeklyEntries) {
        if (!isPublishedEntry(entry)) continue;
        const canonicalSlug = `weekly/${resolveEditorialSlug(entry.id)}`;
        const explicitTerm = entry.data.githubDiscussionTerm?.trim();
        if (explicitTerm || !map.has(canonicalSlug)) {
          map.set(canonicalSlug, explicitTerm || canonicalSlug);
        }
      }

      for (const entry of essayEntries) {
        if (!isPublishedEntry(entry)) continue;
        const canonicalSlug = `essays/${resolveEditorialSlug(entry.id)}`;
        const explicitTerm = entry.data.githubDiscussionTerm?.trim();
        if (explicitTerm || !map.has(canonicalSlug)) {
          map.set(canonicalSlug, explicitTerm || canonicalSlug);
        }
      }

      for (const entry of productEntries) {
        const canonicalSlug = `products/${entry.data.slug.trim()}`;
        if (!map.has(canonicalSlug)) {
          map.set(canonicalSlug, canonicalSlug);
        }
      }

      return map;
    } catch {
      return null;
    }
  })();

  return cachedContentTermMapPromise;
}

async function resolveTrustedTarget(
  slug: string,
  customResolver?: ContentTargetResolver,
): Promise<ContentCommentTarget> {
  if (customResolver) {
    const resolved = await customResolver(slug);
    return resolved ?? { exists: false, discussionTerm: slug };
  }

  const termMap = await loadTrustedContentTermMap();
  if (!termMap) {
    // Pure Node unit tests without astro:content virtual module
    return { exists: true, discussionTerm: slug };
  }

  const term = termMap.get(slug);
  if (!term) {
    return { exists: false, discussionTerm: slug };
  }
  return { exists: true, discussionTerm: term };
}

function extractTargetResolver(locals: unknown): ContentTargetResolver | undefined {
  if (locals && typeof locals === "object" && "resolveContentTarget" in locals) {
    const fn = (locals as Record<string, unknown>).resolveContentTarget;
    if (typeof fn === "function") {
      return fn as ContentTargetResolver;
    }
  }
  return undefined;
}

export const GET: APIRoute = async ({ request, locals }) => {
  const url = new URL(request.url);
  const rawSlug = url.searchParams.get("slug");

  if (!isValidCommentSlug(rawSlug)) {
    return jsonResponse({ error: "Invalid slug parameter" }, 400);
  }

  const slug = rawSlug.trim();
  const { env, ctx } = await resolveWorkerRuntime(locals);
  const target = await resolveTrustedTarget(slug, extractTargetResolver(locals));

  if (!target.exists) {
    return jsonResponse({ error: "Unknown content slug" }, 404);
  }

  if (!env.DB) {
    return jsonResponse(emptyDegradedResult(), 200);
  }

  try {
    const result = await readUnifiedComments(
      { slug, discussionTerm: target.discussionTerm },
      env,
      ctx ? { ctx } : undefined,
    );
    return jsonResponse(result, 200);
  } catch {
    return jsonResponse(emptyDegradedResult(), 200);
  }
};

export async function handleCommentsPost(
  request: Request,
  env: BlogEnv,
  options: CommentsPostOptions = {},
): Promise<Response> {
  // Step 1: Same-origin CSRF guard, Idempotency-Key validation, JSON + Zod validation
  const originCheck = verifySameOrigin(request, env);
  if (!originCheck.ok) {
    return jsonResponse(
      { error: originCheck.reason ?? "Forbidden origin.", code: "invalid_origin" },
      403,
    );
  }

  const rawIdempotencyKey = request.headers.get("Idempotency-Key");
  if (!isValidIdempotencyKey(rawIdempotencyKey)) {
    return jsonResponse(
      {
        error: "Missing or invalid Idempotency-Key header (16-128 visible ASCII chars).",
        code: "invalid_idempotency_key",
      },
      400,
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body.", code: "invalid_json" }, 400);
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return jsonResponse(
      { error: "Request body must be a JSON object.", code: "invalid_body" },
      400,
    );
  }

  const parsedInput = commentSubmitSchema.safeParse(rawBody);
  if (!parsedInput.success) {
    return jsonResponse(
      { error: "Invalid comment submission payload.", code: "validation_error" },
      400,
    );
  }

  const { contentSlug, locale, body, authorName, parentId, turnstileToken } = parsedInput.data;
  if (!isValidCommentSlug(contentSlug)) {
    return jsonResponse({ error: "Invalid content slug.", code: "invalid_slug" }, 400);
  }

  const normalizedBody = stripControlChars(body.replace(/\r\n?/g, "\n"), true).trim();
  if (!normalizedBody || [...normalizedBody].length > MAX_COMMENT_BODY_CHARS) {
    return jsonResponse(
      {
        error: `Comment body must be 1 to ${MAX_COMMENT_BODY_CHARS} characters.`,
        code: "invalid_body_length",
      },
      400,
    );
  }

  const cleanedAuthorName =
    authorName !== undefined
      ? stripControlChars(authorName, false).replace(/\s+/g, " ").trim()
      : undefined;
  if (cleanedAuthorName !== undefined && [...cleanedAuthorName].length > MAX_AUTHOR_NAME_CHARS) {
    return jsonResponse(
      {
        error: `Author name must be at most ${MAX_AUTHOR_NAME_CHARS} characters.`,
        code: "invalid_author_name",
      },
      400,
    );
  }

  const normalizedParentId = parentId && parentId.length > 0 ? parentId : null;
  if (normalizedParentId !== null && !UUID_RE.test(normalizedParentId)) {
    return jsonResponse({ error: "Invalid parentId format.", code: "invalid_parent_id" }, 400);
  }

  const target = await resolveTrustedTarget(contentSlug, options.resolveTarget);
  if (!target.exists) {
    return jsonResponse({ error: "Unknown content slug.", code: "unknown_slug" }, 404);
  }

  if (!env.DB) {
    return jsonResponse(
      { error: "Database binding is not configured.", code: "db_unavailable" },
      503,
    );
  }

  // Step 2: Optional session lookup -> actorScope
  const cfConnectingIp = request.headers.get("CF-Connecting-IP")?.trim() || undefined;
  const clientIp = cfConnectingIp || "local-dev-anonymous";
  const ipHash = await computePresenceIpHash(clientIp, env.IP_HASH_SECRET);
  const nowFn = options.now ?? (() => new Date());
  const session = await resolveSessionFromRequest(request, env, { now: nowFn });
  const actorScope = session ? `user:${session.userId}` : `anon:${ipHash}`;

  // Step 3: Domain-isolated SHA-256 idempotency digest
  const scopedKey = await sha256Hex(`${actorScope}:${contentSlug}:${rawIdempotencyKey}`);

  // Step 4: Check idempotency BEFORE rate-limiting and Turnstile verification
  const existingReceipt = await findIdempotentComment(env, scopedKey);
  if (existingReceipt) {
    return jsonResponse(
      {
        id: existingReceipt.id,
        status: existingReceipt.status,
        moderationState: existingReceipt.moderationState,
      },
      200,
    );
  }

  // Step 5: Atomic fixed-window rate limits (5 / 10m and 15 / 1h by ipHash)
  const now = nowFn();
  const shortLimit = await consumeRateLimit(env, {
    bucketKey: `comment:submit:10m:${ipHash}`,
    limit: RATE_LIMIT_10M_MAX,
    windowMs: RATE_LIMIT_10M_WINDOW_MS,
    now,
    generateId: options.generateId,
  });
  if (!shortLimit.allowed) {
    return jsonResponse(
      {
        error: "Rate limit exceeded (5 comments per 10 minutes).",
        code: "rate_limited",
      },
      429,
      { "Retry-After": String(shortLimit.retryAfterSeconds) },
    );
  }

  const longLimit = await consumeRateLimit(env, {
    bucketKey: `comment:submit:1h:${ipHash}`,
    limit: RATE_LIMIT_1H_MAX,
    windowMs: RATE_LIMIT_1H_WINDOW_MS,
    now,
    generateId: options.generateId,
  });
  if (!longLimit.allowed) {
    return jsonResponse(
      {
        error: "Hourly rate limit exceeded (15 comments per hour).",
        code: "rate_limited",
      },
      429,
      { "Retry-After": String(longLimit.retryAfterSeconds) },
    );
  }

  // Step 6: Server-side Cloudflare Turnstile verification (5s timeout + hostname check)
  const turnstileResult = await verifyTurnstileToken(
    {
      token: turnstileToken,
      secretKey: env.TURNSTILE_SECRET_KEY,
      siteOrigin: env.SITE_ORIGIN,
      requestUrl: request.url,
      remoteIp: cfConnectingIp,
    },
    {
      fetch: options.turnstileFetch,
      timeoutMs: options.turnstileTimeoutMs,
    },
  );
  if (!turnstileResult.ok) {
    return jsonResponse(
      {
        error: "Turnstile verification failed.",
        code: "turnstile_failed",
      },
      403,
    );
  }

  // Step 7: Reply depth validation (<= 2 layers) & XSS-safe Markdown sanitization
  if (normalizedParentId !== null) {
    const parentCheck = await validateReplyParent(env, contentSlug, normalizedParentId);
    if (!parentCheck.ok) {
      return jsonResponse({ error: parentCheck.message, code: parentCheck.code }, 400);
    }
  }

  const bodySanitizedHtml = sanitizeCommentMarkdown(normalizedBody);
  if (!bodySanitizedHtml) {
    return jsonResponse(
      { error: "Comment body is empty after sanitization.", code: "empty_sanitized_body" },
      400,
    );
  }

  const resolvedUserId = session ? session.userId : null;
  const resolvedAuthorType = session ? (session.provider ?? "anonymous") : "anonymous";
  const resolvedAuthorName = session
    ? session.displayName
    : cleanedAuthorName ||
      generateAnonymousName(
        detectOsHintFromUserAgent(request.headers.get("User-Agent") ?? ""),
        ipHash,
      );
  const resolvedEmailHash = session ? session.emailHash : null;

  // Step 8: Race-safe idempotent insert + inline-first moderation pipeline
  const insertResult = await insertCommentIdempotent(
    env,
    {
      contentSlug,
      contentType: resolveContentTypeFromSlug(contentSlug),
      locale,
      parentId: normalizedParentId,
      userId: resolvedUserId,
      authorType: resolvedAuthorType,
      authorName: resolvedAuthorName,
      authorEmailHash: resolvedEmailHash,
      bodyMarkdown: normalizedBody,
      bodySanitizedHtml,
      ipHash,
      scopedIdempotencyKey: scopedKey,
    },
    {
      now: nowFn,
      generateId: options.generateId,
    },
  );

  if (!insertResult.created) {
    return jsonResponse(
      {
        id: insertResult.receipt.id,
        status: insertResult.receipt.status,
        moderationState: insertResult.receipt.moderationState,
      },
      200,
    );
  }

  const moderationPromise = runModerationPipeline(
    {
      id: insertResult.comment.id,
      contentSlug: insertResult.comment.contentSlug,
      contentType: insertResult.comment.contentType,
      locale: insertResult.comment.locale,
      authorType: insertResult.comment.authorType,
      authorRole: session?.role ?? "reader",
      authorName: insertResult.comment.authorName,
      body: insertResult.comment.bodyMarkdown,
      createdAt: insertResult.comment.createdAt,
    },
    env,
    {
      ...options.moderationOptions,
      onNotifyHuman: async (notification) => {
        if (options.moderationOptions?.onNotifyHuman) {
          await options.moderationOptions.onNotifyHuman(notification);
          return;
        }
        await sendModerationAlertEmail(notification, env, options.resendOptions);
      },
    },
  ).catch(() => undefined);

  const inlineTimeoutMs = Math.max(0, options.inlineModerationTimeoutMs ?? 2500);
  let inlineTimer: ReturnType<typeof setTimeout> | undefined;
  let inlineOutcome: Awaited<typeof moderationPromise> | null = null;
  try {
    inlineOutcome = await Promise.race([
      moderationPromise,
      new Promise<null>((resolve) => {
        inlineTimer = setTimeout(() => resolve(null), inlineTimeoutMs);
      }),
    ]);
  } finally {
    if (inlineTimer !== undefined) {
      clearTimeout(inlineTimer);
    }
  }

  if (
    inlineOutcome &&
    inlineOutcome.applied &&
    (inlineOutcome.status === "approved" || inlineOutcome.status === "rejected")
  ) {
    return jsonResponse(
      {
        id: insertResult.receipt.id,
        status: inlineOutcome.status,
        moderationState: inlineOutcome.moderationState,
      },
      201,
    );
  }

  if (options.ctx?.waitUntil) {
    options.ctx.waitUntil(moderationPromise);
  } else {
    void moderationPromise;
  }

  return jsonResponse(
    {
      id: insertResult.receipt.id,
      status: insertResult.receipt.status,
      moderationState: insertResult.receipt.moderationState,
    },
    202,
  );
}

export const POST: APIRoute = async ({ request, locals }) => {
  const { env, ctx } = await resolveWorkerRuntime(locals);
  return handleCommentsPost(request, env, {
    ctx,
    resolveTarget: extractTargetResolver(locals),
  });
};
