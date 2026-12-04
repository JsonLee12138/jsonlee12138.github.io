import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import type { BlogEnv } from "../src/lib/db/env";
import { auditTypeScriptDbPortability } from "../src/lib/db/portability";
import {
  executeEmailModerationAction,
  inspectEmailModerationAction,
} from "../src/lib/moderation/actions";
import type { ModerationHumanNotification } from "../src/lib/moderation/pipeline";
import {
  buildConfirmActionPayload,
  buildEmailActionPayload,
  RESEND_DAILY_BUCKET_KEY,
  RESEND_HOURLY_BUCKET_KEY,
  sendModerationAlertEmail,
} from "../src/lib/moderation/resend";
import {
  DAILY_DIGEST_CRON,
  ORPHAN_RESCUE_CRON,
  runScheduledMaintenance,
} from "../src/lib/moderation/scheduled";
import { verifySameOrigin } from "../src/lib/security/csrf";
import {
  constantTimeSha256Equal,
  generateRandomNonce,
  sha256Hex,
  signHmacSha256Base64Url,
  verifyHmacSha256Base64Url,
} from "../src/lib/security/hmac";
import { consumeRateLimit } from "../src/lib/security/rate-limit";
import { uuidv7 } from "../src/lib/uuid7";
import {
  handleModerationActionGet,
  handleModerationActionPost,
} from "../src/pages/api/comments/moderation-action";
import { handleOpsCommentDetailGet } from "../src/pages/api/ops/moderation/comments/[id]";
import { handleOpsCommentDecisionPost } from "../src/pages/api/ops/moderation/comments/[id]/decision";
import { handleOpsPendingGet } from "../src/pages/api/ops/moderation/pending";
import { handleOpsStatsGet } from "../src/pages/api/ops/moderation/stats";

const { mockAstroHandle } = vi.hoisted(() => ({
  mockAstroHandle: vi.fn(async () => new Response("astro-ok", { status: 200 })),
}));

vi.mock("@astrojs/cloudflare/handler", () => ({
  handle: mockAstroHandle,
}));

vi.mock("cloudflare:workers", () => ({
  env: {},
}));

import worker from "../src/worker";

const ROOT = resolve(import.meta.dirname, "..");
const SCHEMA_SQL = readFileSync(resolve(ROOT, "migrations/0001_initial_schema.sql"), "utf8");

function createMigratedSqliteDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA_SQL);
  return db;
}

function toSqlParams(values: unknown[]): SQLInputValue[] {
  return values.map((v) => (v === undefined ? null : (v as SQLInputValue)));
}

function createD1Adapter(
  sqlite: DatabaseSync,
  hooks?: {
    beforeStatementRun?: (sql: string, params: unknown[]) => Promise<void> | void;
  },
): D1Database {
  const makePrepared = (sql: string, boundParams: unknown[] = []): D1PreparedStatement => {
    const stmt: D1PreparedStatement = {
      bind(...values: unknown[]) {
        return makePrepared(sql, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const prepared = sqlite.prepare(sql);
        const row = prepared.get(...toSqlParams(boundParams)) as
          | Record<string, unknown>
          | undefined;
        if (!row) {
          return null;
        }
        if (colName !== undefined) {
          return (row[colName] as T) ?? null;
        }
        return row as T;
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        if (hooks?.beforeStatementRun) {
          await hooks.beforeStatementRun(sql, boundParams);
        }
        const prepared = sqlite.prepare(sql);
        const info = prepared.run(...toSqlParams(boundParams));
        return {
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: Number(info.changes),
            last_row_id: Number(info.lastInsertRowid),
            changed_db: Number(info.changes) > 0,
            changes: Number(info.changes),
          },
          results: [],
        };
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const prepared = sqlite.prepare(sql);
        const rows = prepared.all(...toSqlParams(boundParams)) as T[];
        return {
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
          },
          results: rows,
        };
      },
      async raw<T = unknown[]>(options?: {
        columnNames?: boolean;
      }): Promise<T[] | [string[], ...T[]]> {
        const prepared = sqlite.prepare(sql);
        const rows = prepared.all(...toSqlParams(boundParams)) as Record<string, unknown>[];
        if (options?.columnNames) {
          const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
          return [cols, ...rows.map((r) => Object.values(r) as T)] as [string[], ...T[]];
        }
        return rows.map((r) => Object.values(r) as T);
      },
    } as D1PreparedStatement;
    return stmt;
  };

  return {
    prepare(query: string) {
      return makePrepared(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const s of statements) {
        results.push(await s.run<T>());
      }
      return results;
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 0, duration: 0 };
    },
    withSession(): D1DatabaseSession {
      throw new Error("withSession is not implemented in test adapter");
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
  };
}

function seedComment(
  sqlite: DatabaseSync,
  overrides: Partial<{
    id: string;
    contentSlug: string;
    contentType: "weekly" | "essays" | "products";
    locale: "en" | "zh";
    authorType: "anonymous" | "github" | "google";
    authorName: string;
    bodyMarkdown: string;
    status: "pending" | "approved" | "rejected" | "deleted";
    moderationState:
      | "queued"
      | "ai_approved"
      | "ai_rejected"
      | "need_human"
      | "degraded_pending"
      | "human_approved"
      | "human_rejected"
      | "human_deleted";
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
  }> = {},
): string {
  const id = overrides.id ?? uuidv7();
  const nowIso = overrides.createdAt ?? "2026-12-04T10:00:00.000Z";
  const updatedAt = overrides.updatedAt ?? nowIso;

  sqlite
    .prepare(
      `INSERT INTO comments (
        id, content_slug, content_type, locale, parent_id, user_id,
        author_type, author_name, author_email_hash, body_markdown, body_sanitized_html,
        status, moderation_state, ip_hash, turnstile_verified, idempotency_key,
        created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, NULL, ?, ?, ?, ?, 'iphash_test', 1, ?, ?, ?, ?)`,
    )
    .run(
      id,
      overrides.contentSlug ?? "weekly/issue-01",
      overrides.contentType ?? "weekly",
      overrides.locale ?? "en",
      overrides.authorType ?? "anonymous",
      overrides.authorName ?? "Alice",
      overrides.bodyMarkdown ?? "Thoughtful comment body",
      `<p>${overrides.bodyMarkdown ?? "Thoughtful comment body"}</p>`,
      overrides.status ?? "pending",
      overrides.moderationState ?? "need_human",
      `idem_${id}`,
      nowIso,
      updatedAt,
      overrides.deletedAt ?? null,
    );

  return id;
}

function extractHiddenInputs(html: string): Record<string, string> {
  const result: Record<string, string> = {};
  const inputRegex = /<input\s+type="hidden"\s+name="([^"]+)"\s+value="([^"]*)"\s*\/>/g;
  let match: RegExpExecArray | null = inputRegex.exec(html);
  while (match !== null) {
    const decoded = match[2]
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&");
    result[match[1]] = decoded;
    match = inputRegex.exec(html);
  }
  return result;
}

function createBaseEnv(sqlite: DatabaseSync, overrides: Partial<BlogEnv> = {}): BlogEnv {
  return {
    DB: createD1Adapter(sqlite),
    SITE_ORIGIN: "https://jsonlee12138.com",
    RESEND_API_KEY: "re_test_secret_key_12345",
    RESEND_FROM_EMAIL: "Moderation <moderation@jsonlee12138.com>",
    OWNER_EMAIL: "owner@jsonlee12138.com",
    EMAIL_ACTION_SECRET: "super-secret-hmac-key-for-tests-32b",
    OPS_MODERATION_API_KEY: "ops-bearer-secret-key-99999",
    DIGEST_CRON_ENABLED: "false",
    ...overrides,
  };
}

describe("JSO-437: Security primitives (HMAC, CSRF, atomic rate-limit)", () => {
  it("signs and verifies HMAC-SHA256 base64url payloads in constant time", async () => {
    const secret = "hmac-secret-value";
    const payload = "tid-1|comment-1|approve|1796400000000|nonce-1";
    const sig = await signHmacSha256Base64Url(secret, payload);

    expect(sig).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await verifyHmacSha256Base64Url(secret, payload, sig)).toBe(true);
    expect(await verifyHmacSha256Base64Url(secret, `${payload}!`, sig)).toBe(false);
    expect(await verifyHmacSha256Base64Url("wrong-secret", payload, sig)).toBe(false);
    expect(await verifyHmacSha256Base64Url(secret, payload, "not-valid-base64===")).toBe(false);

    const nonce = generateRandomNonce(32);
    expect(nonce.length).toBeGreaterThanOrEqual(43);
    const hash = await sha256Hex(nonce);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await constantTimeSha256Equal("abc", "abc")).toBe(true);
    expect(await constantTimeSha256Equal("abc", "abcd")).toBe(false);
  });

  it("enforces strict same-origin CSRF checks aligned with SITE_ORIGIN and dev localhost", () => {
    const prodEnv = { SITE_ORIGIN: "https://jsonlee12138.com" };

    expect(
      verifySameOrigin(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: { Origin: "https://jsonlee12138.com" },
        }),
        prodEnv,
      ).ok,
    ).toBe(true);

    expect(
      verifySameOrigin(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
        }),
        prodEnv,
      ).ok,
    ).toBe(false);

    expect(
      verifySameOrigin(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: { Origin: "https://evil.example" },
        }),
        prodEnv,
      ).ok,
    ).toBe(false);

    // Production request rejects http://localhost Origin
    expect(
      verifySameOrigin(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: { Origin: "http://localhost:4321" },
        }),
        prodEnv,
      ).ok,
    ).toBe(false);

    // Local dev request accepts localhost / 127.0.0.1
    expect(
      verifySameOrigin(
        new Request("http://localhost:4321/api/comments/moderation-action", {
          method: "POST",
          headers: { Origin: "http://127.0.0.1:4321" },
        }),
        prodEnv,
      ).ok,
    ).toBe(true);
  });

  it("resets hit_count to 1 and refreshes window_start/expires_at when rate_limit_windows expires", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const env = createBaseEnv(sqlite);
      const t1 = new Date("2026-12-04T10:15:00.000Z");
      const t2 = new Date("2026-12-04T10:45:00.000Z");
      const t3 = new Date("2026-12-04T11:00:00.000Z");

      const r1 = await consumeRateLimit(env, {
        bucketKey: "test:hourly",
        limit: 2,
        windowMs: 3600_000,
        now: t1,
      });
      expect(r1).toMatchObject({
        hitCount: 1,
        allowed: true,
        retryAfterSeconds: 0,
        windowStart: "2026-12-04T10:00:00.000Z",
        expiresAt: "2026-12-04T11:00:00.000Z",
      });

      const r2 = await consumeRateLimit(env, {
        bucketKey: "test:hourly",
        limit: 2,
        windowMs: 3600_000,
        now: t2,
      });
      expect(r2).toMatchObject({ hitCount: 2, allowed: true, retryAfterSeconds: 0 });

      const r3Blocked = await consumeRateLimit(env, {
        bucketKey: "test:hourly",
        limit: 2,
        windowMs: 3600_000,
        now: t2,
      });
      expect(r3Blocked.hitCount).toBe(3);
      expect(r3Blocked.allowed).toBe(false);
      expect(r3Blocked.retryAfterSeconds).toBe(900);

      // Next hour: expires_at <= excluded.window_start triggers hit_count = 1 and refreshed timestamps
      const rNextWindow = await consumeRateLimit(env, {
        bucketKey: "test:hourly",
        limit: 2,
        windowMs: 3600_000,
        now: t3,
      });
      expect(rNextWindow).toMatchObject({
        hitCount: 1,
        allowed: true,
        retryAfterSeconds: 0,
        windowStart: "2026-12-04T11:00:00.000Z",
        expiresAt: "2026-12-04T12:00:00.000Z",
      });

      const persisted = sqlite
        .prepare(
          "SELECT hit_count, window_start, expires_at FROM rate_limit_windows WHERE bucket_key = ?",
        )
        .get("test:hourly") as { hit_count: number; window_start: string; expires_at: string };
      expect(persisted).toEqual({
        hit_count: 1,
        window_start: "2026-12-04T11:00:00.000Z",
        expires_at: "2026-12-04T12:00:00.000Z",
      });
    } finally {
      sqlite.close();
    }
  });
});

describe("JSO-437: Resend email delivery, HTML escaping, and 5/hr + 40/day anti-storm", () => {
  it("HTML-escapes authorName and comment body, stores only hashed nonces, and enforces 5/hr & 40/day quotas", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const sentRequests: Array<{ subject: string; html: string; text: string }> = [];
      const mockFetch: typeof fetch = vi.fn(async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as {
          subject: string;
          html: string;
          text: string;
        };
        sentRequests.push(parsed);
        return new Response(JSON.stringify({ id: `email_${sentRequests.length}` }), {
          status: 200,
        });
      });

      const env = createBaseEnv(sqlite);
      let currentMs = Date.parse("2026-12-04T02:05:00.000Z");

      for (let i = 1; i <= 6; i += 1) {
        const cid = seedComment(sqlite, {
          authorName: `Mallory <script>alert(${i})</script>`,
          bodyMarkdown: `Hello <img src=x onerror=alert('xss')> & "quote"`,
          moderationState: "need_human",
        });

        const notif: ModerationHumanNotification = {
          commentId: cid,
          contentSlug: i === 1 ? "weekly/issue-01\r\nBcc: evil@example.com" : "weekly/issue-01",
          locale: "en",
          authorType: "anonymous",
          authorName:
            i === 1
              ? "Mallory\r\nInjected-Header: 1 <script>alert(1)</script>"
              : `Mallory <script>alert(${i})</script>`,
          body: `Hello <img src=x onerror=alert('xss')> & "quote"`,
          createdAt: new Date(currentMs).toISOString(),
          moderationState: "need_human",
          reason: "Borderline <script>reason</script>",
          confidence: 0.62,
          source: "ai_pipeline",
        };

        const res = await sendModerationAlertEmail(notif, env, {
          fetch: mockFetch,
          now: () => new Date(currentMs),
        });

        if (i <= 4) {
          expect(res.sent).toBe(true);
          expect(res.antiStormNoticeIncluded).toBe(false);
        } else if (i === 5) {
          expect(res.sent).toBe(true);
          expect(res.antiStormNoticeIncluded).toBe(true);
        } else {
          expect(res.sent).toBe(false);
          expect(res.rateLimited).toBe(true);
          expect(res.limitScope).toBe("hourly");
        }
      }

      expect(sentRequests).toHaveLength(5);
      expect(sentRequests[0].subject).not.toMatch(/[\r\n]/);
      expect(sentRequests[0].html).not.toContain("<script>");
      expect(sentRequests[0].html).not.toContain("<img ");
      expect(sentRequests[0].html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(sentRequests[0].html).toContain("&lt;img src=x onerror=alert(&#39;xss&#39;)&gt;");
      expect(sentRequests[4].subject).toContain("[Anti-Storm 5/5]");
      expect(sentRequests[4].html).toContain("Anti-Storm Notice");

      // Daily bucket must only have 5 hits (6th hourly-blocked attempt did NOT consume daily quota)
      const dailyRow = sqlite
        .prepare("SELECT hit_count FROM rate_limit_windows WHERE bucket_key = ?")
        .get(RESEND_DAILY_BUCKET_KEY) as { hit_count: number };
      expect(dailyRow.hit_count).toBe(5);

      // Verify raw nonces are NOT stored in moderation_action_tokens (only 64-char SHA-256 hex)
      const tokenRows = sqlite
        .prepare("SELECT token_hash FROM moderation_action_tokens")
        .all() as Array<{ token_hash: string }>;
      expect(tokenRows).toHaveLength(15); // 5 sent emails * 3 actions
      for (const row of tokenRows) {
        expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
      }

      // Simulate 7 more hours (5 emails each = 35 more -> 40 total in the same day)
      for (let hour = 1; hour <= 7; hour += 1) {
        currentMs = Date.parse("2026-12-04T02:05:00.000Z") + hour * 3600_000;
        for (let j = 1; j <= 5; j += 1) {
          const cid = seedComment(sqlite, { moderationState: "degraded_pending" });
          const res = await sendModerationAlertEmail(
            {
              commentId: cid,
              contentSlug: "essays/hello",
              locale: "zh",
              authorType: "github",
              authorName: "Bob",
              body: "Check",
              createdAt: new Date(currentMs).toISOString(),
              moderationState: "degraded_pending",
              reason: "Timeout",
              confidence: null,
              source: "ai_pipeline",
            },
            env,
            { fetch: mockFetch, now: () => new Date(currentMs) },
          );
          expect(res.sent).toBe(true);
        }
      }

      expect(sentRequests).toHaveLength(40);

      // 41st email in a new hour on the same UTC day is blocked by daily 40/day quota
      currentMs = Date.parse("2026-12-04T10:05:00.000Z");
      const cid41 = seedComment(sqlite, { moderationState: "need_human" });
      const blockedDaily = await sendModerationAlertEmail(
        {
          commentId: cid41,
          contentSlug: "weekly/issue-01",
          locale: "en",
          authorType: "anonymous",
          authorName: "Eve",
          body: "41st",
          createdAt: new Date(currentMs).toISOString(),
          moderationState: "need_human",
          reason: "Unclear",
          confidence: 0.5,
          source: "ai_pipeline",
        },
        env,
        { fetch: mockFetch, now: () => new Date(currentMs) },
      );
      expect(blockedDaily.sent).toBe(false);
      expect(blockedDaily.rateLimited).toBe(true);
      expect(blockedDaily.limitScope).toBe("daily");
      expect(sentRequests).toHaveLength(40);

      // Verify hourly bucket exists too
      const hourlyRow = sqlite
        .prepare("SELECT hit_count FROM rate_limit_windows WHERE bucket_key = ?")
        .get(RESEND_HOURLY_BUCKET_KEY) as { hit_count: number };
      expect(hourlyRow.hit_count).toBe(1);
    } finally {
      sqlite.close();
    }
  });
});

describe("JSO-437: Two-stage HMAC email action + claim_id atomic batch + concurrency", () => {
  it("handles scanner GET prefetches with zero side effects, rejects forged confirmSig, and atomically executes POST", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const env = createBaseEnv(sqlite);
      const commentId = seedComment(sqlite, {
        authorName: "ScannerTarget <script>",
        bodyMarkdown: "Pending comment <script>alert(1)</script>",
        status: "pending",
        moderationState: "need_human",
      });

      const sendRes = await sendModerationAlertEmail(
        {
          commentId,
          contentSlug: "weekly/issue-02",
          locale: "en",
          authorType: "anonymous",
          authorName: "ScannerTarget <script>",
          body: "Pending comment <script>alert(1)</script>",
          createdAt: "2026-12-04T10:00:00.000Z",
          moderationState: "need_human",
          reason: "Need review",
          confidence: 0.6,
          source: "ai_pipeline",
        },
        env,
        {
          fetch: async () => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }),
          now: () => new Date("2026-12-04T10:01:00.000Z"),
        },
      );
      expect(sendRes.sent).toBe(true);
      const approveUrl = sendRes.actionUrls!.approve;
      const rejectUrl = sendRes.actionUrls!.reject;

      // Stage 1: Simulate 3 email security-scanner GET prefetches
      let confirmFields: Record<string, string> = {};
      for (let i = 0; i < 3; i += 1) {
        const getRes = await handleModerationActionGet(new Request(approveUrl), env, {
          now: () => new Date("2026-12-04T10:02:00.000Z"),
        });
        expect(getRes.status).toBe(200);
        expect(getRes.headers.get("Cache-Control")).toBe("no-store");
        expect(getRes.headers.get("Referrer-Policy")).toBe("no-referrer");
        expect(getRes.headers.get("X-Robots-Tag")).toBe("noindex");
        expect(getRes.headers.get("X-Frame-Options")).toBe("DENY");
        expect(getRes.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
        const html = await getRes.text();
        expect(html).not.toContain("<script>alert(1)</script>");
        confirmFields = extractHiddenInputs(html);
        expect(confirmFields.confirmSig).toBeTruthy();
        expect(confirmFields.confirmExp).toBeTruthy();
      }

      // Zero DB side effects after 3 GET prefetches
      const commentBeforePost = sqlite
        .prepare("SELECT status, moderation_state FROM comments WHERE id = ?")
        .get(commentId) as { status: string; moderation_state: string };
      expect(commentBeforePost).toEqual({ status: "pending", moderation_state: "need_human" });
      const auditsBeforePost = sqlite
        .prepare("SELECT COUNT(*) AS cnt FROM audit_logs WHERE target_id = ?")
        .get(commentId) as { cnt: number };
      expect(auditsBeforePost.cnt).toBe(0);

      // Tampered query signature -> 403
      const badSigUrl = new URL(approveUrl);
      badSigUrl.searchParams.set("sig", "tampered_sig_value_aaaaaaaaaaaaaaaaaaaaaaaa");
      const badGet = await handleModerationActionGet(new Request(badSigUrl.toString()), env);
      expect(badGet.status).toBe(403);
      expect(badGet.headers.get("Cache-Control")).toBe("no-store");

      // JSON literal `null` body -> 403 (never 500 TypeError)
      const jsonNullPost = await handleModerationActionPost(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: {
            Origin: "https://jsonlee12138.com",
            "Content-Type": "application/json",
          },
          body: "null",
        }),
        env,
        { now: () => new Date("2026-12-04T10:02:30.000Z") },
      );
      expect(jsonNullPost.status).toBe(403);
      expect(jsonNullPost.headers.get("X-Frame-Options")).toBe("DENY");

      // Cross-origin POST -> 403
      const crossOriginPost = await handleModerationActionPost(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: {
            Origin: "https://evil.example",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(confirmFields).toString(),
        }),
        env,
        { now: () => new Date("2026-12-04T10:02:30.000Z") },
      );
      expect(crossOriginPost.status).toBe(403);

      // Tampered confirmSig / spliced action -> 403 with zero DB side effects
      const splicedSig = await signHmacSha256Base64Url(
        env.EMAIL_ACTION_SECRET!,
        buildEmailActionPayload({
          tid: confirmFields.tid,
          commentId: confirmFields.commentId,
          action: "delete",
          exp: confirmFields.exp,
          nonce: confirmFields.nonce,
        }),
      );
      const splicedPost = await handleModerationActionPost(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: {
            Origin: "https://jsonlee12138.com",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            ...confirmFields,
            action: "delete",
            sig: splicedSig,
            // confirmSig still bound to original `approve` payload!
          }).toString(),
        }),
        env,
        { now: () => new Date("2026-12-04T10:02:30.000Z") },
      );
      expect(splicedPost.status).toBe(403);

      // Expired confirmExp -> 410
      const expiredConfirmPost = await handleModerationActionPost(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: {
            Origin: "https://jsonlee12138.com",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(confirmFields).toString(),
        }),
        env,
        { now: () => new Date("2026-12-04T10:10:00.000Z") },
      );
      expect(expiredConfirmPost.status).toBe(410);

      // Stage 2 valid POST -> 200 OK
      const validPost = await handleModerationActionPost(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: {
            Origin: "https://jsonlee12138.com",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(confirmFields).toString(),
        }),
        env,
        { now: () => new Date("2026-12-04T10:03:00.000Z") },
      );
      expect(validPost.status).toBe(200);
      expect(validPost.headers.get("Cache-Control")).toBe("no-store");

      const commentAfter = sqlite
        .prepare("SELECT status, moderation_state, deleted_at FROM comments WHERE id = ?")
        .get(commentId) as { status: string; moderation_state: string; deleted_at: string | null };
      expect(commentAfter).toEqual({
        status: "approved",
        moderation_state: "human_approved",
        deleted_at: null,
      });

      const tokensAfter = sqlite
        .prepare(
          "SELECT action, used_at, revoked_at, claim_id FROM moderation_action_tokens WHERE comment_id = ?",
        )
        .all(commentId) as Array<{
        action: string;
        used_at: string | null;
        revoked_at: string | null;
        claim_id: string | null;
      }>;
      const approveToken = tokensAfter.find((t) => t.action === "approve")!;
      const rejectToken = tokensAfter.find((t) => t.action === "reject")!;
      const deleteToken = tokensAfter.find((t) => t.action === "delete")!;
      expect(approveToken.used_at).toBe("2026-12-04T10:03:00.000Z");
      expect(approveToken.claim_id).toBeTruthy();
      expect(rejectToken.revoked_at).toBe("2026-12-04T10:03:00.000Z");
      expect(deleteToken.revoked_at).toBe("2026-12-04T10:03:00.000Z");

      // Replay POST -> 410 Gone, zero side effects
      const replayPost = await handleModerationActionPost(
        new Request("https://jsonlee12138.com/api/comments/moderation-action", {
          method: "POST",
          headers: {
            Origin: "https://jsonlee12138.com",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(confirmFields).toString(),
        }),
        env,
        { now: () => new Date("2026-12-04T10:03:05.000Z") },
      );
      expect(replayPost.status).toBe(410);

      // Clicking sibling `reject` link -> 410 Gone
      const siblingGet = await handleModerationActionGet(new Request(rejectUrl), env, {
        now: () => new Date("2026-12-04T10:03:10.000Z"),
      });
      expect(siblingGet.status).toBe(410);

      const auditsAfter = sqlite
        .prepare("SELECT actor_type, action FROM audit_logs WHERE target_id = ?")
        .all(commentId) as Array<{ actor_type: string; action: string }>;
      expect(auditsAfter).toEqual([
        { actor_type: "owner_email", action: "email_moderation_approved" },
      ]);
    } finally {
      sqlite.close();
    }
  });

  it("guarantees claim_id single-winner atomicity under concurrent double-click race", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const baseEnv = createBaseEnv(sqlite);
      const commentId = seedComment(sqlite, { moderationState: "need_human" });

      const sendRes = await sendModerationAlertEmail(
        {
          commentId,
          contentSlug: "essays/concurrency",
          locale: "en",
          authorType: "anonymous",
          authorName: "Racer",
          body: "Race test",
          createdAt: "2026-12-04T10:00:00.000Z",
          moderationState: "need_human",
          reason: "Race",
          confidence: 0.5,
          source: "ai_pipeline",
        },
        baseEnv,
        {
          fetch: async () => new Response(JSON.stringify({ id: "email_race" }), { status: 200 }),
          now: () => new Date("2026-12-04T10:01:00.000Z"),
        },
      );

      const deleteInspect = await inspectEmailModerationAction(
        Object.fromEntries(new URL(sendRes.actionUrls!.delete).searchParams.entries()),
        baseEnv,
        { now: () => new Date("2026-12-04T10:02:00.000Z") },
      );
      expect(deleteInspect.ok).toBe(true);
      if (!deleteInspect.ok) throw new Error("Expected inspect to succeed");

      // Synchronize two concurrent POSTs right before the claim UPDATE statement
      let waiters = 0;
      let releaseBarrier: (() => void) | undefined;
      const barrier = new Promise<void>((res) => {
        releaseBarrier = res;
      });

      const racingAdapter = createD1Adapter(sqlite, {
        async beforeStatementRun(sql) {
          if (sql.includes("UPDATE moderation_action_tokens") && sql.includes("SET used_at")) {
            waiters += 1;
            if (waiters === 2 && releaseBarrier) {
              releaseBarrier();
            }
            await barrier;
          }
        },
      });
      const racingEnv: BlogEnv = { ...baseEnv, DB: racingAdapter };

      // Also verify confirmSig with a second distinct confirmExp for the second click
      const confirmExp2 = String(Date.parse("2026-12-04T10:02:01.000Z") + 5 * 60 * 1000);
      const confirmSig2 = await signHmacSha256Base64Url(
        baseEnv.EMAIL_ACTION_SECRET!,
        buildConfirmActionPayload({
          tid: deleteInspect.payload.tid,
          commentId: deleteInspect.payload.commentId,
          action: "delete",
          exp: deleteInspect.payload.exp,
          nonce: deleteInspect.payload.nonce,
          confirmExp: confirmExp2,
        }),
      );

      const [resA, resB] = await Promise.all([
        executeEmailModerationAction(deleteInspect.payload, racingEnv, {
          now: () => new Date("2026-12-04T10:02:05.000Z"),
        }),
        executeEmailModerationAction(
          { ...deleteInspect.payload, confirmExp: confirmExp2, confirmSig: confirmSig2 },
          racingEnv,
          { now: () => new Date("2026-12-04T10:02:05.000Z") },
        ),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 410]);

      const finalComment = sqlite
        .prepare("SELECT status, moderation_state, deleted_at FROM comments WHERE id = ?")
        .get(commentId) as { status: string; moderation_state: string; deleted_at: string | null };
      expect(finalComment).toEqual({
        status: "deleted",
        moderation_state: "human_deleted",
        deleted_at: "2026-12-04T10:02:05.000Z",
      });

      const auditRows = sqlite
        .prepare("SELECT action, actor_type FROM audit_logs WHERE target_id = ?")
        .all(commentId) as Array<{ action: string; actor_type: string }>;
      expect(auditRows).toEqual([
        { action: "email_moderation_deleted", actor_type: "owner_email" },
      ]);
    } finally {
      sqlite.close();
    }
  });

  it("enforces cross-action mutual exclusion when sibling approve and delete links race concurrently", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const baseEnv = createBaseEnv(sqlite);
      const commentId = seedComment(sqlite, { moderationState: "need_human" });

      const sendRes = await sendModerationAlertEmail(
        {
          commentId,
          contentSlug: "essays/sibling-race",
          locale: "en",
          authorType: "anonymous",
          authorName: "SiblingRacer",
          body: "Cross-action race",
          createdAt: "2026-12-04T10:00:00.000Z",
          moderationState: "need_human",
          reason: "Race",
          confidence: 0.5,
          source: "ai_pipeline",
        },
        baseEnv,
        {
          fetch: async () =>
            new Response(JSON.stringify({ id: "email_sibling_race" }), { status: 200 }),
          now: () => new Date("2026-12-04T10:01:00.000Z"),
        },
      );

      const [approveInspect, deleteInspect] = await Promise.all([
        inspectEmailModerationAction(
          Object.fromEntries(new URL(sendRes.actionUrls!.approve).searchParams.entries()),
          baseEnv,
          { now: () => new Date("2026-12-04T10:02:00.000Z") },
        ),
        inspectEmailModerationAction(
          Object.fromEntries(new URL(sendRes.actionUrls!.delete).searchParams.entries()),
          baseEnv,
          { now: () => new Date("2026-12-04T10:02:00.000Z") },
        ),
      ]);
      expect(approveInspect.ok).toBe(true);
      expect(deleteInspect.ok).toBe(true);
      if (!approveInspect.ok || !deleteInspect.ok) {
        throw new Error("Expected both sibling inspections to succeed");
      }

      let waiters = 0;
      let releaseBarrier: (() => void) | undefined;
      const barrier = new Promise<void>((res) => {
        releaseBarrier = res;
      });

      const racingAdapter = createD1Adapter(sqlite, {
        async beforeStatementRun(sql) {
          if (sql.includes("UPDATE moderation_action_tokens") && sql.includes("SET used_at")) {
            waiters += 1;
            if (waiters === 2 && releaseBarrier) {
              releaseBarrier();
            }
            await barrier;
          }
        },
      });
      const racingEnv: BlogEnv = { ...baseEnv, DB: racingAdapter };

      const [resApprove, resDelete] = await Promise.all([
        executeEmailModerationAction(approveInspect.payload, racingEnv, {
          now: () => new Date("2026-12-04T10:02:05.000Z"),
        }),
        executeEmailModerationAction(deleteInspect.payload, racingEnv, {
          now: () => new Date("2026-12-04T10:02:05.000Z"),
        }),
      ]);

      const statuses = [resApprove.status, resDelete.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 410]);

      const auditRows = sqlite
        .prepare("SELECT action, actor_type FROM audit_logs WHERE target_id = ?")
        .all(commentId) as Array<{ action: string; actor_type: string }>;
      expect(auditRows).toHaveLength(1);

      const tokens = sqlite
        .prepare(
          "SELECT action, used_at, revoked_at FROM moderation_action_tokens WHERE comment_id = ?",
        )
        .all(commentId) as Array<{
        action: string;
        used_at: string | null;
        revoked_at: string | null;
      }>;
      expect(tokens.filter((t) => t.used_at !== null)).toHaveLength(1);
      expect(tokens.filter((t) => t.revoked_at !== null)).toHaveLength(2);
    } finally {
      sqlite.close();
    }
  });
});

describe("JSO-437: Dual Cron (*/15 & 0 1 * * *) and Worker scheduled() handler", () => {
  it("runs orphan rescue only on */15 * * * * and never triggers daily digest", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const sentSubjects: string[] = [];
      const mockFetch: typeof fetch = vi.fn(async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as { subject: string };
        sentSubjects.push(parsed.subject);
        return new Response(JSON.stringify({ id: "email_rescue" }), { status: 200 });
      });

      const env = createBaseEnv(sqlite, { DIGEST_CRON_ENABLED: "true" });
      const staleId = seedComment(sqlite, {
        status: "pending",
        moderationState: "queued",
        createdAt: "2026-12-04T09:50:00.000Z",
      });
      const freshId = seedComment(sqlite, {
        status: "pending",
        moderationState: "queued",
        createdAt: "2026-12-04T09:58:00.000Z",
      });

      const outcome = await runScheduledMaintenance(
        {
          cron: ORPHAN_RESCUE_CRON,
          scheduledTime: Date.parse("2026-12-04T10:00:00.000Z"),
        },
        env,
        { fetch: mockFetch },
      );

      expect(outcome.kind).toBe("orphan_rescue");
      if (outcome.kind === "orphan_rescue") {
        expect(outcome.rescue.rescuedCommentIds).toEqual([staleId]);
      }
      expect(sentSubjects).toHaveLength(1);
      expect(sentSubjects[0]).toContain("degraded_pending");
      expect(sentSubjects[0]).not.toContain("Daily Digest");

      const freshRow = sqlite
        .prepare("SELECT moderation_state FROM comments WHERE id = ?")
        .get(freshId) as { moderation_state: string };
      expect(freshRow.moderation_state).toBe("queued");

      // Mark freshId as AI-approved so 10:15 run sees zero stale queued comments
      sqlite
        .prepare(
          "UPDATE comments SET status = 'approved', moderation_state = 'ai_approved' WHERE id = ?",
        )
        .run(freshId);

      // Second run with zero stale queued comments -> zero emails
      const outcomeEmpty = await runScheduledMaintenance(
        {
          cron: ORPHAN_RESCUE_CRON,
          scheduledTime: Date.parse("2026-12-04T10:15:00.000Z"),
        },
        env,
        { fetch: mockFetch },
      );
      expect(outcomeEmpty.kind).toBe("orphan_rescue");
      expect(sentSubjects).toHaveLength(1);
    } finally {
      sqlite.close();
    }
  });

  it("cleans expired rows on 0 1 * * * and respects DIGEST_CRON_ENABLED & quiet-when-zero", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const sentSubjects: string[] = [];
      const mockFetch: typeof fetch = vi.fn(async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as { subject: string };
        sentSubjects.push(parsed.subject);
        return new Response(JSON.stringify({ id: "email_digest" }), { status: 200 });
      });

      const userId = uuidv7();
      sqlite
        .prepare(
          "INSERT INTO users (id, display_name, role, created_at, updated_at) VALUES (?, 'U', 'reader', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')",
        )
        .run(userId);
      sqlite
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, 'sess_exp', '2026-12-04T00:00:00.000Z', '2026-12-01T00:00:00.000Z')",
        )
        .run(uuidv7(), userId);
      sqlite
        .prepare(
          "INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, 'sess_live', '2026-12-10T00:00:00.000Z', '2026-12-01T00:00:00.000Z')",
        )
        .run(uuidv7(), userId);
      sqlite
        .prepare(
          "INSERT INTO rate_limit_windows (id, bucket_key, window_start, hit_count, expires_at, updated_at) VALUES (?, 'expired_rl', '2026-12-03T00:00:00.000Z', 3, '2026-12-03T01:00:00.000Z', '2026-12-03T00:00:00.000Z')",
        )
        .run(uuidv7());

      const cId = seedComment(sqlite, {
        status: "pending",
        moderationState: "need_human",
        createdAt: "2026-12-04T00:30:00.000Z",
      });
      sqlite
        .prepare(
          "INSERT INTO moderation_action_tokens (id, comment_id, action, token_hash, expires_at, created_at) VALUES (?, ?, 'approve', 'tok_exp', '2026-12-04T00:59:00.000Z', '2026-11-27T00:00:00.000Z')",
        )
        .run(uuidv7(), cId);

      // 1. DIGEST_CRON_ENABLED="false": purges expired rows, skips digest email
      const disabledEnv = createBaseEnv(sqlite, { DIGEST_CRON_ENABLED: "false" });
      const resDisabled = await runScheduledMaintenance(
        {
          cron: DAILY_DIGEST_CRON,
          scheduledTime: Date.parse("2026-12-04T01:00:00.000Z"),
        },
        disabledEnv,
        { fetch: mockFetch },
      );
      expect(resDisabled).toEqual({
        cron: DAILY_DIGEST_CRON,
        kind: "daily_cleanup_and_digest",
        purged: {
          moderationActionTokens: 1,
          userSessions: 1,
          rateLimitWindows: 1,
        },
        digest: { sent: false, skippedReason: "disabled" },
      });
      expect(sentSubjects).toHaveLength(0);

      // Live session remains untouched
      const liveSessions = sqlite.prepare("SELECT token_hash FROM user_sessions").all() as Array<{
        token_hash: string;
      }>;
      expect(liveSessions).toEqual([{ token_hash: "sess_live" }]);

      // 2. DIGEST_CRON_ENABLED="true" with active pending/new comment -> sends 1 digest email
      const enabledEnv = createBaseEnv(sqlite, { DIGEST_CRON_ENABLED: "true" });
      const resEnabled = await runScheduledMaintenance(
        {
          cron: DAILY_DIGEST_CRON,
          scheduledTime: Date.parse("2026-12-04T01:00:00.000Z"),
        },
        enabledEnv,
        { fetch: mockFetch },
      );
      expect(resEnabled.kind).toBe("daily_cleanup_and_digest");
      if (resEnabled.kind === "daily_cleanup_and_digest") {
        expect(resEnabled.digest.sent).toBe(true);
      }
      expect(sentSubjects).toHaveLength(1);
      expect(sentSubjects[0]).toContain("[Daily Digest]");

      // 3. DIGEST_CRON_ENABLED="true" with zero activity & zero pending -> quiet-when-zero
      sqlite.exec("DELETE FROM comments");
      const resQuiet = await runScheduledMaintenance(
        {
          cron: DAILY_DIGEST_CRON,
          scheduledTime: Date.parse("2026-12-04T01:00:00.000Z"),
        },
        enabledEnv,
        { fetch: mockFetch },
      );
      if (resQuiet.kind === "daily_cleanup_and_digest") {
        expect(resQuiet.digest).toEqual({ sent: false, skippedReason: "no_activity" });
      }
      expect(sentSubjects).toHaveLength(1);
    } finally {
      sqlite.close();
    }
  });

  it("wires worker.scheduled() to ctx.waitUntil()", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const env = createBaseEnv(sqlite);
      const waitUntilPromises: Promise<unknown>[] = [];
      const ctx = {
        waitUntil(promise: Promise<unknown>) {
          waitUntilPromises.push(promise);
        },
        passThroughOnException() {},
      } as unknown as ExecutionContext;

      await worker.scheduled(
        {
          cron: ORPHAN_RESCUE_CRON,
          scheduledTime: Date.parse("2026-12-04T10:00:00.000Z"),
          noRetry() {},
        },
        env as unknown as Env,
        ctx,
      );

      expect(waitUntilPromises).toHaveLength(1);
      await Promise.all(waitUntilPromises);
    } finally {
      sqlite.close();
    }
  });
});

describe("JSO-437: Headless Ops Moderation API (/api/ops/moderation/*)", () => {
  it("enforces strict Bearer auth (401, zero Cookie fallback), read-only /pending, atomic /decision + token revocation, and /stats", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const env = createBaseEnv(sqlite);

      // Auth failures: missing header, wrong bearer, Cookie-only attempt -> 401
      const unauthPending = await handleOpsPendingGet(
        new Request("https://jsonlee12138.com/api/ops/moderation/pending", {
          headers: { Cookie: "blog_session=should_never_be_accepted" },
        }),
        env,
      );
      expect(unauthPending.status).toBe(401);

      const wrongBearerStats = await handleOpsStatsGet(
        new Request("https://jsonlee12138.com/api/ops/moderation/stats", {
          headers: { Authorization: "Bearer wrong-key" },
        }),
        env,
      );
      expect(wrongBearerStats.status).toBe(401);

      // Seed stale queued (>5m), fresh queued (<5m), need_human, and ai_approved
      const staleTime = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const freshTime = new Date(Date.now() - 60 * 1000).toISOString();
      const staleId = seedComment(sqlite, {
        status: "pending",
        moderationState: "queued",
        createdAt: staleTime,
      });
      const freshId = seedComment(sqlite, {
        status: "pending",
        moderationState: "queued",
        createdAt: freshTime,
      });
      const humanId = seedComment(sqlite, {
        status: "pending",
        moderationState: "need_human",
        createdAt: staleTime,
      });
      seedComment(sqlite, {
        status: "approved",
        moderationState: "ai_approved",
        createdAt: staleTime,
      });

      // Generate email tokens for `humanId` to verify Ops decision revokes them
      const sendRes = await sendModerationAlertEmail(
        {
          commentId: humanId,
          contentSlug: "weekly/issue-01",
          locale: "en",
          authorType: "anonymous",
          authorName: "Alice",
          body: "Needs ops",
          createdAt: staleTime,
          moderationState: "need_human",
          reason: "Borderline",
          confidence: 0.5,
          source: "ai_pipeline",
        },
        env,
        {
          fetch: async () => new Response(JSON.stringify({ id: "email_ops" }), { status: 200 }),
        },
      );
      expect(sendRes.sent).toBe(true);

      const authHeaders = { Authorization: `Bearer ${env.OPS_MODERATION_API_KEY}` };

      // GET /pending (strictly read-only, annotates isStaleQueued)
      const pendingRes = await handleOpsPendingGet(
        new Request("https://jsonlee12138.com/api/ops/moderation/pending", {
          headers: authHeaders,
        }),
        env,
      );
      expect(pendingRes.status).toBe(200);
      const pendingJson = (await pendingRes.json()) as {
        items: Array<{ id: string; isStaleQueued: boolean; moderationState: string }>;
        totalPending: number;
        staleQueuedCount: number;
      };
      expect(pendingJson.totalPending).toBe(3);
      expect(pendingJson.staleQueuedCount).toBe(1);
      expect(pendingJson.items.find((i) => i.id === staleId)?.isStaleQueued).toBe(true);
      expect(pendingJson.items.find((i) => i.id === freshId)?.isStaleQueued).toBe(false);
      expect(pendingJson.items.find((i) => i.id === humanId)?.isStaleQueued).toBe(false);

      // Verify GET /pending made ZERO writes (stale queued remains `queued`, zero audit_logs)
      const staleRowAfterPending = sqlite
        .prepare("SELECT moderation_state FROM comments WHERE id = ?")
        .get(staleId) as { moderation_state: string };
      expect(staleRowAfterPending.moderation_state).toBe("queued");

      // GET /comments/:id
      const detailRes = await handleOpsCommentDetailGet(
        new Request(`https://jsonlee12138.com/api/ops/moderation/comments/${humanId}`, {
          headers: authHeaders,
        }),
        humanId,
        env,
      );
      expect(detailRes.status).toBe(200);
      const detailJson = (await detailRes.json()) as {
        ok: boolean;
        comment: { id: string };
        actionTokens: Array<Record<string, unknown>>;
      };
      expect(detailJson.comment.id).toBe(humanId);
      expect(detailJson.actionTokens).toHaveLength(3);
      expect(detailJson.actionTokens[0].token_hash).toBeUndefined();

      // POST /comments/:id/decision -> revokes all 3 email tokens + writes audit_logs actor_type='ops_bot'
      const decisionRes = await handleOpsCommentDecisionPost(
        new Request(`https://jsonlee12138.com/api/ops/moderation/comments/${humanId}/decision`, {
          method: "POST",
          headers: {
            ...authHeaders,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "reject",
            reason: "Spam links verified by ops bot",
            actorRef: "ops-agent-v1",
          }),
        }),
        humanId,
        env,
      );
      expect(decisionRes.status).toBe(200);
      const decisionJson = (await decisionRes.json()) as {
        ok: boolean;
        commentStatus: string;
        moderationState: string;
        revokedTokenCount: number;
      };
      expect(decisionJson).toMatchObject({
        ok: true,
        commentStatus: "rejected",
        moderationState: "human_rejected",
        revokedTokenCount: 3,
      });

      const opsAudit = sqlite
        .prepare("SELECT actor_type, actor_ref, action FROM audit_logs WHERE target_id = ?")
        .all(humanId) as Array<{ actor_type: string; actor_ref: string; action: string }>;
      expect(opsAudit).toEqual([
        { actor_type: "ops_bot", actor_ref: "ops-agent-v1", action: "ops_moderation_rejected" },
      ]);

      // Email link for that comment now returns 410 Gone
      const staleEmailClick = await handleModerationActionGet(
        new Request(sendRes.actionUrls!.approve),
        env,
      );
      expect(staleEmailClick.status).toBe(410);

      // GET /stats
      const statsRes = await handleOpsStatsGet(
        new Request("https://jsonlee12138.com/api/ops/moderation/stats", {
          headers: authHeaders,
        }),
        env,
      );
      expect(statsRes.status).toBe(200);
      const statsJson = (await statsRes.json()) as {
        ok: boolean;
        stats: {
          totals: { totalComments: number; pending: number; approved: number; rejected: number };
          pendingBreakdown: { queued: number; staleQueued: number };
          activeEmailTokens: number;
        };
      };
      expect(statsJson.stats.totals).toMatchObject({
        totalComments: 4,
        pending: 2,
        approved: 1,
        rejected: 1,
      });
      expect(statsJson.stats.pendingBreakdown).toMatchObject({
        queued: 2,
        staleQueued: 1,
      });
      expect(statsJson.stats.activeEmailTokens).toBe(0);
    } finally {
      sqlite.close();
    }
  });
});

describe("JSO-437: ANSI-SQL portability audit across security and moderation modules", () => {
  it("verifies zero forbidden SQLite-only syntax in src/lib/security/*.ts and src/lib/moderation/*.ts", () => {
    const dirs = [
      { abs: resolve(ROOT, "src/lib/security"), label: "src/lib/security" },
      { abs: resolve(ROOT, "src/lib/moderation"), label: "src/lib/moderation" },
    ];

    for (const dir of dirs) {
      const files = readdirSync(dir.abs)
        .filter((name) => name.endsWith(".ts"))
        .sort();
      expect(files.length).toBeGreaterThan(0);

      for (const file of files) {
        const content = readFileSync(resolve(dir.abs, file), "utf8");
        expect(auditTypeScriptDbPortability(content, `${dir.label}/${file}`)).toEqual([]);
      }
    }
  });
});
