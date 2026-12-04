/**
 * Resend moderation email & daily digest sender with:
 * - 3 UUID v7 `moderation_action_tokens` (7-day TTL, SHA-256 hashed nonce only)
 * - Dual-window `rate_limit_windows` anti-storm guard (<= 5/hour, <= 40/day)
 * - Strict HTML entity escaping for untrusted author names and comment bodies
 */

import { type BlogEnv, requireDatabase } from "../db/env";
import { generateRandomNonce, sha256Hex, signHmacSha256Base64Url } from "../security/hmac";
import { consumeRateLimit } from "../security/rate-limit";
import { uuidv7 } from "../uuid7";
import type { ModerationHumanNotification } from "./pipeline";
import { sanitizeErrorMessage } from "./types";

export const EMAIL_ACTION_TYPES = ["approve", "reject", "delete"] as const;
export type EmailModerationActionType = (typeof EMAIL_ACTION_TYPES)[number];

export const EMAIL_ACTION_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CONFIRM_SIGNATURE_TTL_MS = 5 * 60 * 1000;
export const RESEND_HOURLY_ALERT_LIMIT = 5;
export const RESEND_DAILY_ALERT_LIMIT = 40;

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_SITE_ORIGIN = "https://jsonlee12138.com";
const DEFAULT_FROM_EMAIL = "JsonLee Blog Moderation <moderation@jsonlee12138.com>";
const RESEND_TIMEOUT_MS = 8000;

export const RESEND_HOURLY_BUCKET_KEY = "resend:moderation:hourly";
export const RESEND_DAILY_BUCKET_KEY = "resend:moderation:daily";

export interface EmailActionPayloadParts {
  tid: string;
  commentId: string;
  action: EmailModerationActionType;
  exp: string;
  nonce: string;
}

export interface ConfirmActionPayloadParts extends EmailActionPayloadParts {
  confirmExp: string;
}

export function buildEmailActionPayload(parts: EmailActionPayloadParts): string {
  return `${parts.tid}|${parts.commentId}|${parts.action}|${parts.exp}|${parts.nonce}`;
}

export function buildConfirmActionPayload(parts: ConfirmActionPayloadParts): string {
  return `confirm|${parts.tid}|${parts.commentId}|${parts.action}|${parts.exp}|${parts.nonce}|${parts.confirmExp}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeEmailSubjectSegment(value: string, maxLength: number): string {
  let cleaned = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += " ";
    } else if (code <= 0x1f || code === 0x7f) {
      continue;
    } else {
      cleaned += value[i];
    }
  }
  return cleaned.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function normalizeSiteOrigin(rawOrigin?: string): string {
  const candidate = (rawOrigin || DEFAULT_SITE_ORIGIN).trim();
  try {
    return new URL(candidate).origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

function buildArticleUrl(
  siteOrigin: string,
  locale: ModerationHumanNotification["locale"],
  contentSlug: string,
): string {
  const cleanSlug = contentSlug.replace(/^\/+/, "");
  const prefix = locale === "zh" ? "/zh/" : "/";
  return `${siteOrigin}${prefix}${cleanSlug}`;
}

export interface ResendSendOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  generateId?: () => string;
  generateNonce?: () => string;
  timeoutMs?: number;
}

export interface SendModerationAlertResult {
  sent: boolean;
  rateLimited: boolean;
  limitScope?: "hourly" | "daily";
  retryAfterSeconds?: number;
  antiStormNoticeIncluded: boolean;
  hourlyHitCount?: number;
  dailyHitCount?: number;
  emailId?: string;
  tokenIds?: Record<EmailModerationActionType, string>;
  actionUrls?: Record<EmailModerationActionType, string>;
  error?: string;
}

export interface DailyDigestMetrics {
  windowStartIso: string;
  windowEndIso: string;
  newComments24h: number;
  aiApproved24h: number;
  aiRejected24h: number;
  humanDecided24h: number;
  pendingNeedHuman: number;
  pendingDegraded: number;
  pendingQueued: number;
}

export interface SendDailyDigestResult {
  sent: boolean;
  skippedReason?: "disabled" | "no_activity" | "not_configured";
  emailId?: string;
  error?: string;
}

interface ResendEmailPayload {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}

async function postResendEmail(
  env: BlogEnv,
  payload: ResendEmailPayload,
  options: Pick<ResendSendOptions, "fetch" | "timeoutMs">,
): Promise<{ ok: true; emailId?: string } | { ok: false; error: string }> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: "RESEND_API_KEY is not configured." };
  }

  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs =
    options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : RESEND_TIMEOUT_MS;
  const secrets = [apiKey, env.EMAIL_ACTION_SECRET, env.OPS_MODERATION_API_KEY];

  const controller = new AbortController();
  const timerId = setTimeout(() => {
    controller.abort(new Error(`Resend request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  try {
    const response = await fetchImpl(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const bodySnippet = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Resend HTTP ${response.status}: ${sanitizeErrorMessage(bodySnippet, secrets)}`,
      };
    }

    const parsed = (await response.json().catch(() => ({}))) as { id?: unknown };
    return {
      ok: true,
      emailId: typeof parsed.id === "string" ? parsed.id : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeErrorMessage(err, secrets),
    };
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Send a moderation alert email to `OWNER_EMAIL` via Resend for a comment in
 * `need_human` or `degraded_pending` state. Enforces 5/hour and 40/day limits
 * via `rate_limit_windows` and generates 3 single-use hashed action tokens.
 */
export async function sendModerationAlertEmail(
  notification: ModerationHumanNotification,
  env: BlogEnv,
  options: ResendSendOptions = {},
): Promise<SendModerationAlertResult> {
  const db = requireDatabase(env);
  const resendApiKey = env.RESEND_API_KEY?.trim();
  const ownerEmail = env.OWNER_EMAIL?.trim();
  const actionSecret = env.EMAIL_ACTION_SECRET?.trim();

  if (!resendApiKey || !ownerEmail || !actionSecret) {
    return {
      sent: false,
      rateLimited: false,
      antiStormNoticeIncluded: false,
      error:
        "Resend moderation email configuration (RESEND_API_KEY, OWNER_EMAIL, EMAIL_ACTION_SECRET) is incomplete.",
    };
  }

  const now = (options.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const expiresAtMs = now.getTime() + EMAIL_ACTION_TOKEN_TTL_MS;
  const expiresAtIso = new Date(expiresAtMs).toISOString();
  const expParam = String(expiresAtMs);
  const generateId = options.generateId ?? uuidv7;
  const generateNonce = options.generateNonce ?? (() => generateRandomNonce(32));

  // Enforce hourly anti-storm cap (<= 5/hour) before touching daily quota so an
  // hourly burst does not exhaust the entire day's quota.
  const hourly = await consumeRateLimit(env, {
    bucketKey: RESEND_HOURLY_BUCKET_KEY,
    limit: RESEND_HOURLY_ALERT_LIMIT,
    windowMs: 60 * 60 * 1000,
    now,
    generateId,
  });

  if (!hourly.allowed) {
    return {
      sent: false,
      rateLimited: true,
      limitScope: "hourly",
      retryAfterSeconds: hourly.retryAfterSeconds,
      antiStormNoticeIncluded: false,
      hourlyHitCount: hourly.hitCount,
    };
  }

  const daily = await consumeRateLimit(env, {
    bucketKey: RESEND_DAILY_BUCKET_KEY,
    limit: RESEND_DAILY_ALERT_LIMIT,
    windowMs: 24 * 60 * 60 * 1000,
    now,
    generateId,
  });

  if (!daily.allowed) {
    return {
      sent: false,
      rateLimited: true,
      limitScope: "daily",
      retryAfterSeconds: daily.retryAfterSeconds,
      antiStormNoticeIncluded: false,
      hourlyHitCount: hourly.hitCount,
      dailyHitCount: daily.hitCount,
    };
  }

  const siteOrigin = normalizeSiteOrigin(env.SITE_ORIGIN);
  const tokenIds = {} as Record<EmailModerationActionType, string>;
  const actionUrls = {} as Record<EmailModerationActionType, string>;
  const insertStatements: D1PreparedStatement[] = [];

  for (const action of EMAIL_ACTION_TYPES) {
    const tid = generateId();
    const nonce = generateNonce();
    const tokenHash = await sha256Hex(nonce);
    const payload = buildEmailActionPayload({
      tid,
      commentId: notification.commentId,
      action,
      exp: expParam,
      nonce,
    });
    const sig = await signHmacSha256Base64Url(actionSecret, payload);

    const url = new URL("/api/comments/moderation-action", siteOrigin);
    url.searchParams.set("tid", tid);
    url.searchParams.set("commentId", notification.commentId);
    url.searchParams.set("action", action);
    url.searchParams.set("exp", expParam);
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("sig", sig);

    tokenIds[action] = tid;
    actionUrls[action] = url.toString();

    insertStatements.push(
      db
        .prepare(
          `INSERT INTO moderation_action_tokens (
            id, comment_id, action, token_hash, claim_id, expires_at, used_at, revoked_at, created_at
          ) VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL, ?)`,
        )
        .bind(tid, notification.commentId, action, tokenHash, expiresAtIso, nowIso),
    );
  }

  await db.batch(insertStatements);

  const antiStormNoticeIncluded = hourly.hitCount === RESEND_HOURLY_ALERT_LIMIT;
  const articleUrl = buildArticleUrl(siteOrigin, notification.locale, notification.contentSlug);
  const confidenceText =
    notification.confidence !== null && Number.isFinite(notification.confidence)
      ? notification.confidence.toFixed(2)
      : "N/A";

  const escapedSlug = escapeHtml(notification.contentSlug);
  const escapedArticleUrl = escapeHtml(articleUrl);
  const escapedAuthorName = escapeHtml(notification.authorName);
  const escapedAuthorType = escapeHtml(notification.authorType);
  const escapedState = escapeHtml(notification.moderationState);
  const escapedReason = escapeHtml(notification.reason);
  const escapedBody = escapeHtml(notification.body);
  const escapedCommentId = escapeHtml(notification.commentId);
  const escapedCreatedAt = escapeHtml(notification.createdAt);

  const antiStormBannerHtml = antiStormNoticeIncluded
    ? `<div style="margin:0 0 16px;padding:12px 14px;border:1px solid #f59e0b;background:#1f1605;color:#fde68a;border-radius:8px;font-size:13px;line-height:1.5;">
        <strong>Anti-Storm Notice (5/${RESEND_HOURLY_ALERT_LIMIT} this hour):</strong>
        Hourly instant-alert limit reached. Additional pending comments this hour will be held silently for the daily digest or Headless Ops API.
      </div>`
    : "";

  const antiStormText = antiStormNoticeIncluded
    ? `\n[ANTI-STORM NOTICE] This is alert ${RESEND_HOURLY_ALERT_LIMIT}/${RESEND_HOURLY_ALERT_LIMIT} this hour. Further pending comments this hour will queue silently for the daily digest or Headless API.\n`
    : "";

  const subjectPrefix = antiStormNoticeIncluded ? "[Anti-Storm 5/5] " : "";
  const safeSubjectSlug = sanitizeEmailSubjectSegment(notification.contentSlug, 96);
  const safeSubjectAuthor = sanitizeEmailSubjectSegment(notification.authorName, 48);
  const subject = `${subjectPrefix}[Moderation: ${notification.moderationState}] ${safeSubjectSlug} — ${safeSubjectAuthor}`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#000000;color:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:620px;margin:0 auto;padding:24px;background:#050507;border:1px solid rgba(255,255,255,0.22);border-radius:12px;">
    <p style="margin:0 0 8px;color:#58f2b6;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">jsonlee12138.com · Comment Moderation</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#f7f7f8;">Action Required: ${escapedState}</h1>
    ${antiStormBannerHtml}
    <table style="width:100%;border-collapse:collapse;margin:0 0 16px;font-size:13px;color:#a6a8b1;">
      <tr><td style="padding:4px 0;width:120px;color:#767a87;">Article</td><td style="padding:4px 0;"><a href="${escapedArticleUrl}" style="color:#58f2b6;">${escapedSlug}</a></td></tr>
      <tr><td style="padding:4px 0;color:#767a87;">Comment ID</td><td style="padding:4px 0;font-family:monospace;">${escapedCommentId}</td></tr>
      <tr><td style="padding:4px 0;color:#767a87;">Author</td><td style="padding:4px 0;">${escapedAuthorName} (${escapedAuthorType})</td></tr>
      <tr><td style="padding:4px 0;color:#767a87;">Submitted</td><td style="padding:4px 0;">${escapedCreatedAt}</td></tr>
      <tr><td style="padding:4px 0;color:#767a87;">Confidence</td><td style="padding:4px 0;">${escapeHtml(confidenceText)}</td></tr>
      <tr><td style="padding:4px 0;color:#767a87;">Reason</td><td style="padding:4px 0;">${escapedReason}</td></tr>
    </table>
    <div style="margin:0 0 20px;padding:14px;background:#0a0a0e;border:1px solid rgba(255,255,255,0.12);border-radius:8px;white-space:pre-wrap;font-size:14px;line-height:1.6;color:#f7f7f8;">${escapedBody}</div>
    <p style="margin:0 0 12px;font-size:12px;color:#a6a8b1;">One-time links (7-day TTL, protected by confirmation step):</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a href="${escapeHtml(actionUrls.approve)}" style="display:inline-block;padding:10px 16px;background:#58f2b6;color:#000000;font-weight:600;text-decoration:none;border-radius:6px;margin-right:8px;">Approve</a>
      <a href="${escapeHtml(actionUrls.reject)}" style="display:inline-block;padding:10px 16px;background:#1f2937;color:#f7f7f8;border:1px solid rgba(255,255,255,0.22);font-weight:600;text-decoration:none;border-radius:6px;margin-right:8px;">Reject</a>
      <a href="${escapeHtml(actionUrls.delete)}" style="display:inline-block;padding:10px 16px;background:#450a0a;color:#fecaca;border:1px solid rgba(248,113,113,0.4);font-weight:600;text-decoration:none;border-radius:6px;">Delete</a>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `jsonlee12138.com · Comment Moderation (${notification.moderationState})`,
    antiStormText,
    `Article: ${notification.contentSlug} (${articleUrl})`,
    `Comment ID: ${notification.commentId}`,
    `Author: ${notification.authorName} (${notification.authorType})`,
    `Submitted: ${notification.createdAt}`,
    `Confidence: ${confidenceText}`,
    `Reason: ${notification.reason}`,
    "",
    "Comment Body:",
    notification.body,
    "",
    "One-time actions (7-day TTL, confirmation required):",
    `- Approve: ${actionUrls.approve}`,
    `- Reject:  ${actionUrls.reject}`,
    `- Delete:  ${actionUrls.delete}`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const from = env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL;
  const sendRes = await postResendEmail(
    env,
    { from, to: [ownerEmail], subject, html, text },
    options,
  );

  if (!sendRes.ok) {
    return {
      sent: false,
      rateLimited: false,
      antiStormNoticeIncluded,
      hourlyHitCount: hourly.hitCount,
      dailyHitCount: daily.hitCount,
      tokenIds,
      actionUrls,
      error: sendRes.error,
    };
  }

  return {
    sent: true,
    rateLimited: false,
    antiStormNoticeIncluded,
    hourlyHitCount: hourly.hitCount,
    dailyHitCount: daily.hitCount,
    emailId: sendRes.emailId,
    tokenIds,
    actionUrls,
  };
}

/**
 * Adapter for `runModerationPipeline` / `rescueStaleQueuedComments` `onNotifyHuman`.
 * Throws only on transport/configuration errors (never on intentional rate-limit suppression).
 */
export function createResendHumanNotifier(
  env: BlogEnv,
  options: ResendSendOptions = {},
): (notification: ModerationHumanNotification) => Promise<void> {
  return async (notification) => {
    const result = await sendModerationAlertEmail(notification, env, options);
    if (!result.sent && !result.rateLimited && result.error) {
      throw new Error(result.error);
    }
  };
}

export async function sendDailyDigestEmail(
  env: BlogEnv,
  metrics: DailyDigestMetrics,
  options: Pick<ResendSendOptions, "fetch" | "timeoutMs"> = {},
): Promise<SendDailyDigestResult> {
  if (env.DIGEST_CRON_ENABLED !== "true") {
    return { sent: false, skippedReason: "disabled" };
  }

  const pendingTotal = metrics.pendingNeedHuman + metrics.pendingDegraded + metrics.pendingQueued;
  if (metrics.newComments24h === 0 && pendingTotal === 0) {
    return { sent: false, skippedReason: "no_activity" };
  }

  const resendApiKey = env.RESEND_API_KEY?.trim();
  const ownerEmail = env.OWNER_EMAIL?.trim();
  if (!resendApiKey || !ownerEmail) {
    return { sent: false, skippedReason: "not_configured" };
  }

  const from = env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL;
  const siteOrigin = normalizeSiteOrigin(env.SITE_ORIGIN);
  const subject = `[Daily Digest] ${pendingTotal} pending · ${metrics.newComments24h} new comments (24h)`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#000000;color:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:24px;background:#050507;border:1px solid rgba(255,255,255,0.22);border-radius:12px;">
    <p style="margin:0 0 8px;color:#58f2b6;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(siteOrigin)} · Daily Moderation Digest</p>
    <h1 style="margin:0 0 16px;font-size:20px;color:#f7f7f8;">24h Moderation Summary</h1>
    <p style="margin:0 0 16px;font-size:12px;color:#767a87;">Window: ${escapeHtml(metrics.windowStartIso)} → ${escapeHtml(metrics.windowEndIso)}</p>
    <ul style="margin:0 0 16px;padding-left:20px;line-height:1.8;font-size:14px;color:#a6a8b1;">
      <li>New comments (24h): <strong style="color:#f7f7f8;">${metrics.newComments24h}</strong></li>
      <li>AI auto-approved (24h): <strong style="color:#58f2b6;">${metrics.aiApproved24h}</strong></li>
      <li>AI auto-rejected (24h): <strong style="color:#f7f7f8;">${metrics.aiRejected24h}</strong></li>
      <li>Human/Ops decided (24h): <strong style="color:#f7f7f8;">${metrics.humanDecided24h}</strong></li>
      <li>Pending need_human: <strong style="color:#fde68a;">${metrics.pendingNeedHuman}</strong></li>
      <li>Pending degraded_pending: <strong style="color:#fca5a5;">${metrics.pendingDegraded}</strong></li>
      <li>Pending queued: <strong style="color:#f7f7f8;">${metrics.pendingQueued}</strong></li>
    </ul>
  </div>
</body>
</html>`;

  const text = [
    `${siteOrigin} · Daily Moderation Digest`,
    `Window: ${metrics.windowStartIso} -> ${metrics.windowEndIso}`,
    `New comments (24h): ${metrics.newComments24h}`,
    `AI auto-approved (24h): ${metrics.aiApproved24h}`,
    `AI auto-rejected (24h): ${metrics.aiRejected24h}`,
    `Human/Ops decided (24h): ${metrics.humanDecided24h}`,
    `Pending need_human: ${metrics.pendingNeedHuman}`,
    `Pending degraded_pending: ${metrics.pendingDegraded}`,
    `Pending queued: ${metrics.pendingQueued}`,
  ].join("\n");

  const sendRes = await postResendEmail(
    env,
    { from, to: [ownerEmail], subject, html, text },
    options,
  );

  if (!sendRes.ok) {
    return { sent: false, error: sendRes.error };
  }

  return { sent: true, emailId: sendRes.emailId };
}
