import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuthButtons } from "../src/components/comments/AuthButtons";
import { CommentForm } from "../src/components/comments/CommentForm";
import { UnifiedComments } from "../src/components/comments/UnifiedComments";
import { PresenceWsClient, probeOptionalAuthUser } from "../src/components/cursors/ws-client";
import { pickNamespaceMessages } from "../src/i18n";
import type { BlogEnv } from "../src/lib/db/env";
import { auditTypeScriptDbPortability } from "../src/lib/db/portability";
import { HEADER_PRESENCE_AUTH_USER, PRESENCE_ROOM_NAME } from "../src/lib/presence/upgrade";
import { sha256Hex } from "../src/lib/security/hmac";
import {
  createPkceChallenge,
  OAUTH_TX_COOKIE_NAME,
  sanitizeReturnTo,
} from "../src/lib/security/oauth";
import { resolvePresenceAuthUser, SESSION_COOKIE_NAME } from "../src/lib/security/session";
import { verifyTurnstileToken } from "../src/lib/security/turnstile";
import { uuidv7 } from "../src/lib/uuid7";
import enComments from "../src/locales/en/comments.json";
import zhComments from "../src/locales/zh/comments.json";
import { handleOAuthCallbackGet } from "../src/pages/api/auth/callback/[provider]";
import { handleGithubAuthGet } from "../src/pages/api/auth/github";
import { handleGoogleAuthGet } from "../src/pages/api/auth/google";
import { handleAuthLogoutPost } from "../src/pages/api/auth/logout";
import { handleAuthMeGet, handleAuthMePatch } from "../src/pages/api/auth/me";
import { handleCommentsPost } from "../src/pages/api/comments/index";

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
const TEST_SLUG = "weekly/001-everyday-ai-tools";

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
      raw: (async <T = unknown[]>(options?: { columnNames?: boolean }) => {
        const rows = sqlite.prepare(sql).all(...toSqlParams(boundParams)) as Record<
          string,
          unknown
        >[];
        if (options?.columnNames) {
          const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
          return [cols, ...rows.map((row) => Object.values(row))] as [string[], ...T[]];
        }
        return rows.map((row) => Object.values(row)) as T[];
      }) as D1PreparedStatement["raw"],
    };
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
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    withSession() {
      return this;
    },
  } as unknown as D1Database;
}

function createBaseEnv(db: D1Database, overrides: Partial<BlogEnv> = {}): BlogEnv {
  return {
    DB: db,
    SITE_ORIGIN: "https://jsonlee12138.com",
    IP_HASH_SECRET: "test-ip-hash-secret",
    TURNSTILE_SITE_KEY: "0x4AAAAAAA_test_site_key",
    TURNSTILE_SECRET_KEY: "0x4AAAAAAA_test_secret_key",
    GITHUB_CLIENT_ID: "gh_client_id",
    GITHUB_CLIENT_SECRET: "gh_client_secret",
    GOOGLE_CLIENT_ID: "google_client_id",
    GOOGLE_CLIENT_SECRET: "google_client_secret",
    OAUTH_STATE_SECRET: "oauth-state-hmac-secret",
    MODERATION_PROVIDER: "openai_compatible",
    OPENAI_COMPATIBLE_BASE_URL: "https://llm.example/v1",
    OPENAI_COMPATIBLE_API_KEY: "sk-test-moderation",
    OPENAI_COMPATIBLE_MODEL: "gpt-4o-mini",
    RESEND_API_KEY: "re_test_key",
    RESEND_FROM_EMAIL: "JsonLee Blog Moderation <moderation@jsonlee12138.com>",
    OWNER_EMAIL: "owner@jsonlee12138.com",
    EMAIL_ACTION_SECRET: "email-action-hmac-secret",
    ...overrides,
  };
}

function extractSetCookies(headers: Headers): string[] {
  const h = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") {
    return h.getSetCookie();
  }
  const single = headers.get("Set-Cookie");
  return single ? [single] : [];
}

function extractCookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(";")[0].trim();
}

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

async function performOAuthLogin(params: {
  provider: "github" | "google";
  env: BlogEnv;
  providerUserId: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  email?: string;
  emailVerified?: boolean;
  returnTo?: string;
}) {
  const startUrl = new URL(`https://jsonlee12138.com/api/auth/${params.provider}`);
  if (params.returnTo !== undefined) {
    startUrl.searchParams.set("returnTo", params.returnTo);
  }
  const startReq = new Request(startUrl.toString());
  const startRes =
    params.provider === "github"
      ? await handleGithubAuthGet(startReq, params.env)
      : await handleGoogleAuthGet(startReq, params.env);

  expect(startRes.status).toBe(302);
  const authLocation = new URL(startRes.headers.get("Location")!);
  const state = authLocation.searchParams.get("state")!;
  const txCookie = extractSetCookies(startRes.headers).find((c) =>
    c.startsWith(`${OAUTH_TX_COOKIE_NAME}=`),
  )!;

  const callbackFetch: typeof fetch = async (input) => {
    const target =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (
      target === "https://github.com/login/oauth/access_token" ||
      target === "https://oauth2.googleapis.com/token"
    ) {
      return new Response(JSON.stringify({ access_token: "oauth-access-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (target === "https://api.github.com/user") {
      return new Response(
        JSON.stringify({
          id: Number.isNaN(Number(params.providerUserId))
            ? params.providerUserId
            : Number(params.providerUserId),
          login: params.username ?? "ghuser",
          name: params.displayName,
          avatar_url: params.avatarUrl ?? "https://avatars.githubusercontent.com/u/1?v=4",
          email: params.email ?? null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (target === "https://openidconnect.googleapis.com/v1/userinfo") {
      return new Response(
        JSON.stringify({
          sub: params.providerUserId,
          name: params.displayName,
          picture: params.avatarUrl ?? "https://lh3.googleusercontent.com/a/avatar",
          email: params.email ?? "reader@example.com",
          email_verified: params.emailVerified ?? true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`Unexpected fetch URL: ${target}`);
  };

  const cbUrl = new URL(`https://jsonlee12138.com/api/auth/callback/${params.provider}`);
  cbUrl.searchParams.set("code", "auth-code-123");
  cbUrl.searchParams.set("state", state);

  const cbRes = await handleOAuthCallbackGet(
    params.provider,
    new Request(cbUrl.toString(), {
      headers: { Cookie: extractCookiePair(txCookie) },
    }),
    params.env,
    { fetch: callbackFetch },
  );

  const setCookies = extractSetCookies(cbRes.headers);
  const sessionCookie = setCookies.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`))!;
  return {
    startRes,
    authLocation,
    cbRes,
    setCookies,
    sessionCookiePair: extractCookiePair(sessionCookie),
  };
}

function createTurnstileOkFetch(hostname = "jsonlee12138.com"): {
  fetch: typeof fetch;
  calls: number;
  getCalls: () => number;
} {
  let count = 0;
  const fetchFn: typeof fetch = async () => {
    count += 1;
    return new Response(JSON.stringify({ success: true, hostname }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return {
    fetch: fetchFn,
    calls: count,
    getCalls: () => count,
  };
}

function buildCommentPostRequest(params: {
  idempotencyKey?: string;
  body?: Record<string, unknown>;
  origin?: string;
  ip?: string;
  cookie?: string;
  url?: string;
}): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Origin: params.origin ?? "https://jsonlee12138.com",
    "CF-Connecting-IP": params.ip ?? "198.51.100.10",
  };
  if (params.idempotencyKey !== undefined) {
    headers["Idempotency-Key"] = params.idempotencyKey;
  }
  if (params.cookie) {
    headers.Cookie = params.cookie;
  }
  return new Request(params.url ?? "https://jsonlee12138.com/api/comments", {
    method: "POST",
    headers,
    body: JSON.stringify(
      params.body ?? {
        contentSlug: TEST_SLUG,
        locale: "en",
        body: "Great engineering notes!",
        authorName: "Alice",
        turnstileToken: "turnstile-token-valid",
      },
    ),
  });
}

describe("JSO-434: Turnstile, OAuth PKCE, comments POST & cursor sync", () => {
  it("enforces Turnstile fail-closed on failure, wrong hostname, timeout, and missing secret, while allowing dev localhost", async () => {
    const failRes = await verifyTurnstileToken(
      {
        token: "tok",
        secretKey: "secret",
        siteOrigin: "https://jsonlee12138.com",
        requestUrl: "https://jsonlee12138.com/api/comments",
      },
      {
        fetch: async () =>
          new Response(
            JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
          ),
      },
    );
    expect(failRes.ok).toBe(false);

    const wrongHostRes = await verifyTurnstileToken(
      {
        token: "tok",
        secretKey: "secret",
        siteOrigin: "https://jsonlee12138.com",
        requestUrl: "https://jsonlee12138.com/api/comments",
      },
      {
        fetch: async () =>
          new Response(JSON.stringify({ success: true, hostname: "evil.example" })),
      },
    );
    expect(wrongHostRes.ok).toBe(false);
    expect(wrongHostRes.reason).toBe("hostname_mismatch");

    const prodLocalhostRes = await verifyTurnstileToken(
      {
        token: "tok",
        secretKey: "secret",
        siteOrigin: "https://jsonlee12138.com",
        requestUrl: "https://jsonlee12138.com/api/comments",
      },
      {
        fetch: async () => new Response(JSON.stringify({ success: true, hostname: "localhost" })),
      },
    );
    expect(prodLocalhostRes.ok).toBe(false);

    const timeoutRes = await verifyTurnstileToken(
      {
        token: "tok",
        secretKey: "secret",
        siteOrigin: "https://jsonlee12138.com",
      },
      {
        fetch: async () => {
          const err = new Error("Request timed out");
          err.name = "TimeoutError";
          throw err;
        },
      },
    );
    expect(timeoutRes.ok).toBe(false);
    expect(timeoutRes.reason).toBe("timeout");

    const missingSecretRes = await verifyTurnstileToken({
      token: "tok",
      secretKey: undefined,
      siteOrigin: "https://jsonlee12138.com",
    });
    expect(missingSecretRes.ok).toBe(false);
    expect(missingSecretRes.reason).toBe("missing_secret");

    const devLocalhostRes = await verifyTurnstileToken(
      {
        token: "tok",
        secretKey: "secret",
        siteOrigin: "https://jsonlee12138.com",
        requestUrl: "http://localhost:4321/api/comments",
      },
      {
        fetch: async () => new Response(JSON.stringify({ success: true, hostname: "localhost" })),
      },
    );
    expect(devLocalhostRes.ok).toBe(true);
  });

  it("enforces domain-isolated idempotency before Turnstile & rate-limit without leaking internal fields", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);
      const turnstile = createTurnstileOkFetch();
      const pendingTasks: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => pendingTasks.push(p) };
      const resolveTarget = async () => ({ exists: true, discussionTerm: TEST_SLUG });

      const moderationFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    decision: "APPROVE",
                    confidence: 0.99,
                    categories: [],
                    reason: "Clean comment",
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      const sharedRawKey = "idem_key_shared_1234567890";

      // 1. First anonymous IP submits with sharedRawKey -> 201 Created via fast inline APPROVE
      const res1 = await handleCommentsPost(
        buildCommentPostRequest({ idempotencyKey: sharedRawKey, ip: "198.51.100.1" }),
        env,
        {
          ctx,
          resolveTarget,
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: moderationFetch } },
        },
      );
      expect(res1.status).toBe(201);
      const body1 = (await res1.json()) as Record<string, unknown>;
      expect(Object.keys(body1).sort()).toEqual(["id", "moderationState", "status"]);
      expect(body1.status).toBe("approved");
      expect(body1.moderationState).toBe("ai_approved");
      expect(turnstile.getCalls()).toBe(1);
      await Promise.all(pendingTasks);

      // 2. Replay by SAME IP + SAME key + SAME slug -> 200 OK minimal receipt, ZERO Turnstile calls!
      const resReplay = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: sharedRawKey,
          ip: "198.51.100.1",
          body: {
            contentSlug: TEST_SLUG,
            locale: "en",
            body: "Great engineering notes!",
            turnstileToken: "already-spent-token",
          },
        }),
        env,
        {
          ctx,
          resolveTarget,
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: moderationFetch } },
        },
      );
      expect(resReplay.status).toBe(200);
      const replayBody = (await resReplay.json()) as Record<string, unknown>;
      expect(Object.keys(replayBody).sort()).toEqual(["id", "moderationState", "status"]);
      expect(replayBody.id).toBe(body1.id);
      expect(replayBody.ip_hash).toBeUndefined();
      expect(replayBody.author_email_hash).toBeUndefined();
      expect(turnstile.getCalls()).toBe(1); // Turnstile NOT called on replay!

      // 3. DIFFERENT IP using the EXACT SAME raw key -> does NOT collide or leak!
      const resOtherIp = await handleCommentsPost(
        buildCommentPostRequest({ idempotencyKey: sharedRawKey, ip: "198.51.100.2" }),
        env,
        {
          ctx,
          resolveTarget,
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: moderationFetch } },
        },
      );
      expect(resOtherIp.status).toBe(201);
      const otherBody = (await resOtherIp.json()) as Record<string, unknown>;
      expect(otherBody.id).not.toBe(body1.id);
      expect(turnstile.getCalls()).toBe(2);

      // 4. Authenticated user from SAME IP 198.51.100.1 using SAME raw key -> isolated to user:${id}!
      const login = await performOAuthLogin({
        provider: "github",
        env,
        providerUserId: "42001",
        displayName: "JsonLee",
      });
      const resAuthed = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: sharedRawKey,
          ip: "198.51.100.1",
          cookie: login.sessionCookiePair,
        }),
        env,
        {
          ctx,
          resolveTarget,
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: moderationFetch } },
        },
      );
      expect(resAuthed.status).toBe(201);
      const authedBody = (await resAuthed.json()) as Record<string, unknown>;
      expect(authedBody.id).not.toBe(body1.id);
      expect(turnstile.getCalls()).toBe(3);
    } finally {
      sqlite.close();
    }
  });

  it("enforces 5/10m and 15/1h rate limits with 429 + Retry-After and Turnstile 403", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);
      const resolveTarget = async () => ({ exists: true, discussionTerm: TEST_SLUG });
      const approveFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    decision: "APPROVE",
                    confidence: 0.99,
                    categories: [],
                    reason: "ok",
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        );

      const baseMs = Date.parse("2026-12-04T12:00:00.000Z");
      const turnstile = createTurnstileOkFetch();

      // Send 5 comments in minute 0 -> all succeed
      for (let i = 0; i < 5; i += 1) {
        const res = await handleCommentsPost(
          buildCommentPostRequest({ idempotencyKey: `rate_10m_w1_key_${i}_pad1234` }),
          env,
          {
            now: () => new Date(baseMs + i * 1000),
            resolveTarget,
            turnstileFetch: turnstile.fetch,
            moderationOptions: { providerDeps: { fetch: approveFetch } },
          },
        );
        expect(res.status).toBe(201);
      }

      // 6th within 10 minutes -> 429 + Retry-After
      const blocked10m = await handleCommentsPost(
        buildCommentPostRequest({ idempotencyKey: "rate_10m_w1_key_blocked_1234" }),
        env,
        {
          now: () => new Date(baseMs + 30_000),
          resolveTarget,
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: approveFetch } },
        },
      );
      expect(blocked10m.status).toBe(429);
      expect(Number(blocked10m.headers.get("Retry-After"))).toBeGreaterThan(0);

      // Next two 10m windows (t+11m and t+22m), 5 each -> total 15 in 1h
      for (const offsetMin of [11, 22]) {
        for (let i = 0; i < 5; i += 1) {
          const res = await handleCommentsPost(
            buildCommentPostRequest({
              idempotencyKey: `rate_1h_m${offsetMin}_key_${i}_pad12`,
            }),
            env,
            {
              now: () => new Date(baseMs + offsetMin * 60_000 + i * 1000),
              resolveTarget,
              turnstileFetch: turnstile.fetch,
              moderationOptions: { providerDeps: { fetch: approveFetch } },
            },
          );
          expect(res.status).toBe(201);
        }
      }

      // 16th in the same hour (t+33m, fresh 10m window) -> 429 on 15/1h!
      const blocked1h = await handleCommentsPost(
        buildCommentPostRequest({ idempotencyKey: "rate_1h_blocked_16th_key_123" }),
        env,
        {
          now: () => new Date(baseMs + 33 * 60_000),
          resolveTarget,
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: approveFetch } },
        },
      );
      expect(blocked1h.status).toBe(429);
      expect(Number(blocked1h.headers.get("Retry-After"))).toBeGreaterThan(0);

      // Fresh IP failing Turnstile (bad token / bad hostname / timeout) -> 403
      const failTurnstile = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: "turnstile_fail_key_12345678",
          ip: "198.51.100.77",
        }),
        env,
        {
          resolveTarget,
          turnstileFetch: async () =>
            new Response(JSON.stringify({ success: true, hostname: "attacker.example" })),
        },
      );
      expect(failTurnstile.status).toBe(403);
    } finally {
      sqlite.close();
    }
  });

  it("enforces 2-layer reply depth and rejects pending, deleted, or nested reply parents", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);
      const resolveTarget = async () => ({ exists: true, discussionTerm: TEST_SLUG });
      const turnstile = createTurnstileOkFetch();

      const nowIso = "2026-12-04T10:00:00.000Z";
      const approvedRootId = uuidv7();
      const approvedChildId = uuidv7();
      const pendingRootId = uuidv7();
      const deletedRootId = uuidv7();

      const insertSeed = (
        id: string,
        parentId: string | null,
        status: string,
        deletedAt: string | null,
      ) => {
        sqlite
          .prepare(
            `INSERT INTO comments (
              id, content_slug, content_type, locale, parent_id, user_id,
              author_type, author_name, author_email_hash, body_markdown,
              body_sanitized_html, status, moderation_state, ip_hash,
              turnstile_verified, idempotency_key, created_at, updated_at, deleted_at
            ) VALUES (?, ?, 'weekly', 'en', ?, NULL, 'anonymous', 'Seed', NULL, 'hi', '<p>hi</p>', ?, 'ai_approved', 'ip1', 1, ?, ?, ?, ?)`,
          )
          .run(id, TEST_SLUG, parentId, status, `seed_${id}`, nowIso, nowIso, deletedAt);
      };

      insertSeed(approvedRootId, null, "approved", null);
      insertSeed(approvedChildId, approvedRootId, "approved", null);
      insertSeed(pendingRootId, null, "pending", null);
      insertSeed(deletedRootId, null, "approved", nowIso);

      // Reply to approved top-level comment -> 202 Accepted
      const okReply = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: "reply_valid_top_level_1234",
          ip: "198.51.100.21",
          body: {
            contentSlug: TEST_SLUG,
            locale: "en",
            parentId: approvedRootId,
            body: "Replying to root comment",
            turnstileToken: "ok",
          },
        }),
        env,
        { resolveTarget, turnstileFetch: turnstile.fetch },
      );
      expect(okReply.status).toBe(202);

      // Reply to 2nd-level reply -> 400 rejected
      const tooDeep = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: "reply_too_deep_level_12345",
          ip: "198.51.100.22",
          body: {
            contentSlug: TEST_SLUG,
            locale: "en",
            parentId: approvedChildId,
            body: "Replying to reply",
            turnstileToken: "ok",
          },
        }),
        env,
        { resolveTarget, turnstileFetch: turnstile.fetch },
      );
      expect(tooDeep.status).toBe(400);
      expect(((await tooDeep.json()) as { code: string }).code).toBe("reply_depth_exceeded");

      // Reply to pending or deleted parent -> 400 rejected
      for (const [idx, badParentId] of [pendingRootId, deletedRootId].entries()) {
        const res = await handleCommentsPost(
          buildCommentPostRequest({
            idempotencyKey: `reply_invalid_parent_${idx}_1234`,
            ip: `198.51.100.3${idx}`,
            body: {
              contentSlug: TEST_SLUG,
              locale: "en",
              parentId: badParentId,
              body: "Should fail",
              turnstileToken: "ok",
            },
          }),
          env,
          { resolveTarget, turnstileFetch: turnstile.fetch },
        );
        expect(res.status).toBe(400);
      }
    } finally {
      sqlite.close();
    }
  });

  it("handles concurrent double-insert race via ON CONFLICT DO NOTHING and runs moderation once", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const winnerId = uuidv7();
      let racedOnce = false;
      const db = createD1Adapter(sqlite, {
        beforeStatementRun: (sql, params) => {
          if (!racedOnce && sql.includes("INSERT INTO comments")) {
            racedOnce = true;
            // Simulate another concurrent request winning the INSERT with the same scoped idempotency_key.
            const scopedKey = params[12] as string;
            const nowIso = "2026-12-04T10:00:00.000Z";
            sqlite
              .prepare(
                `INSERT INTO comments (
                  id, content_slug, content_type, locale, parent_id, user_id,
                  author_type, author_name, author_email_hash, body_markdown,
                  body_sanitized_html, status, moderation_state, ip_hash,
                  turnstile_verified, idempotency_key, created_at, updated_at, deleted_at
                ) VALUES (?, ?, 'weekly', 'en', NULL, NULL, 'anonymous', 'Winner', NULL, 'hi', '<p>hi</p>', 'pending', 'queued', 'ip1', 1, ?, ?, ?, NULL)`,
              )
              .run(winnerId, TEST_SLUG, scopedKey, nowIso, nowIso);
          }
        },
      });
      const env = createBaseEnv(db);
      const turnstile = createTurnstileOkFetch();
      const moderationSpy = vi.fn(async () => ({
        decision: "APPROVE" as const,
        confidence: 0.99,
        categories: [],
        reason: "ok",
        providerVersion: "test-v1",
      }));

      const res = await handleCommentsPost(
        buildCommentPostRequest({ idempotencyKey: "concurrent_race_key_123456" }),
        env,
        {
          resolveTarget: async () => ({ exists: true, discussionTerm: TEST_SLUG }),
          turnstileFetch: turnstile.fetch,
          moderationOptions: {
            provider: { id: "openai_compatible", version: "test-v1", moderate: moderationSpy },
          },
        },
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as { id: string; status: string; moderationState: string };
      expect(body).toEqual({
        id: winnerId,
        status: "pending",
        moderationState: "queued",
      });
      expect(moderationSpy).not.toHaveBeenCalled();
    } finally {
      sqlite.close();
    }
  });

  it("runs POST /api/comments -> runModerationPipeline -> NEED_HUMAN -> sendModerationAlertEmail with 3 action tokens", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);
      const turnstile = createTurnstileOkFetch();
      const pendingTasks: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => pendingTasks.push(p) };
      const resendRequests: Array<{ url: string; body: unknown }> = [];

      const moderationFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    decision: "NEED_HUMAN",
                    confidence: 0.52,
                    categories: ["borderline"],
                    reason: "Needs owner review",
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      const resendFetch: typeof fetch = async (input, init) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        resendRequests.push({
          url,
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        return new Response(JSON.stringify({ id: "email_test_123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      };

      const res = await handleCommentsPost(
        buildCommentPostRequest({ idempotencyKey: "e2e_need_human_alert_1234" }),
        env,
        {
          ctx,
          resolveTarget: async () => ({ exists: true, discussionTerm: TEST_SLUG }),
          turnstileFetch: turnstile.fetch,
          moderationOptions: { providerDeps: { fetch: moderationFetch } },
          resendOptions: { fetch: resendFetch },
        },
      );

      expect(res.status).toBe(202);
      const created = (await res.json()) as { id: string };
      await Promise.all(pendingTasks);

      const commentRow = sqlite
        .prepare("SELECT status, moderation_state FROM comments WHERE id = ?")
        .get(created.id) as { status: string; moderation_state: string };
      expect(commentRow).toEqual({
        status: "pending",
        moderation_state: "need_human",
      });

      const tokens = sqlite
        .prepare(
          "SELECT action, token_hash FROM moderation_action_tokens WHERE comment_id = ? ORDER BY action ASC",
        )
        .all(created.id) as Array<{ action: string; token_hash: string }>;
      expect(tokens.map((t) => t.action)).toEqual(["approve", "delete", "reject"]);
      expect(tokens.every((t) => /^[0-9a-f]{64}$/.test(t.token_hash))).toBe(true);
      expect(resendRequests).toHaveLength(1);
      expect(resendRequests[0].url).toBe("https://api.resend.com/emails");

      // Also verify degraded_pending path when AI provider fails -> still triggers sendModerationAlertEmail & 3 tokens
      const degradedTasks: Promise<unknown>[] = [];
      const degradedRes = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: "e2e_degraded_pending_1234",
          ip: "198.51.100.88",
        }),
        env,
        {
          ctx: { waitUntil: (p: Promise<unknown>) => degradedTasks.push(p) },
          resolveTarget: async () => ({ exists: true, discussionTerm: TEST_SLUG }),
          turnstileFetch: turnstile.fetch,
          moderationOptions: {
            providerDeps: {
              fetch: async () => new Response("upstream error", { status: 503 }),
            },
          },
          resendOptions: { fetch: resendFetch },
        },
      );
      expect(degradedRes.status).toBe(202);
      const degradedCreated = (await degradedRes.json()) as { id: string };
      await Promise.all(degradedTasks);

      const degradedRow = sqlite
        .prepare("SELECT status, moderation_state FROM comments WHERE id = ?")
        .get(degradedCreated.id) as { status: string; moderation_state: string };
      expect(degradedRow).toEqual({
        status: "pending",
        moderation_state: "degraded_pending",
      });
      const degradedTokens = sqlite
        .prepare(
          "SELECT action FROM moderation_action_tokens WHERE comment_id = ? ORDER BY action ASC",
        )
        .all(degradedCreated.id) as Array<{ action: string }>;
      expect(degradedTokens.map((t) => t.action)).toEqual(["approve", "delete", "reject"]);
      expect(resendRequests).toHaveLength(2);
    } finally {
      sqlite.close();
    }
  });

  it("supports GitHub & Google OAuth PKCE, rejects Open Redirect/state tampering/wechat, keeps accounts separate by provider, and wires logout + presence", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);

      // 1. Open Redirect sanitizer rejects unsafe paths & preserves valid relative path
      expect(sanitizeReturnTo("//evil.com")).toBe("/");
      expect(sanitizeReturnTo("https://evil.com/steal")).toBe("/");
      expect(sanitizeReturnTo("/\\evil.com")).toBe("/");
      expect(sanitizeReturnTo("/%2fevil.com")).toBe("/");
      expect(sanitizeReturnTo("/weekly/001\r\nSet-Cookie: a=1")).toBe("/");
      expect(sanitizeReturnTo("/weekly/001-everyday-ai-tools#comments-mount")).toBe(
        "/weekly/001-everyday-ai-tools#comments-mount",
      );

      // 2. Unsupported providers (including wechat/douyin) are rejected and clear blog_oauth_tx
      const wechatRes = await handleOAuthCallbackGet(
        "wechat",
        new Request("https://jsonlee12138.com/api/auth/callback/wechat?code=1&state=2"),
        env,
      );
      expect(wechatRes.status).toBe(404);
      expect(wechatRes.headers.get("Set-Cookie")).toContain(`${OAUTH_TX_COOKIE_NAME}=;`);

      // 3. Start GitHub OAuth with PKCE S256 & safe returnTo, verify tampered state fails & clears tx cookie
      const startRes = await handleGithubAuthGet(
        new Request(
          "https://jsonlee12138.com/api/auth/github?returnTo=%2Fweekly%2F001-everyday-ai-tools%23comments-mount",
        ),
        env,
      );
      expect(startRes.status).toBe(302);
      const authUrl = new URL(startRes.headers.get("Location")!);
      expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
      expect(authUrl.searchParams.get("code_challenge")).toBeTruthy();

      const txCookie = extractSetCookies(startRes.headers)[0];
      expect(txCookie).toContain("HttpOnly");
      expect(txCookie).toContain("SameSite=Lax");
      expect(txCookie).toContain("Secure");

      const tamperedStateRes = await handleOAuthCallbackGet(
        "github",
        new Request(
          "https://jsonlee12138.com/api/auth/callback/github?code=abc&state=tampered-state",
          {
            headers: { Cookie: extractCookiePair(txCookie) },
          },
        ),
        env,
      );
      expect(tamperedStateRes.status).toBe(403);
      expect(tamperedStateRes.headers.get("Set-Cookie")).toContain(`${OAUTH_TX_COOKIE_NAME}=;`);
      expect(tamperedStateRes.headers.get("Set-Cookie")).toContain("Max-Age=0");

      // 4. Login with GitHub (email same@example.com) and Google (same email same@example.com) -> TWO distinct users!
      const ghLogin = await performOAuthLogin({
        provider: "github",
        env,
        providerUserId: "10001",
        displayName: "Json GitHub",
        email: "same@example.com",
        returnTo: "//evil.com", // should safely fall back to "/"
      });
      expect(ghLogin.cbRes.status).toBe(302);
      expect(ghLogin.cbRes.headers.get("Location")).toBe("/");
      expect(
        ghLogin.setCookies.some(
          (c) => c.startsWith(`${OAUTH_TX_COOKIE_NAME}=;`) && c.includes("Max-Age=0"),
        ),
      ).toBe(true);

      const googleLogin = await performOAuthLogin({
        provider: "google",
        env,
        providerUserId: "google-sub-999",
        displayName: "Json Google",
        email: "same@example.com",
        emailVerified: true,
        returnTo: "/weekly/001-everyday-ai-tools",
      });
      expect(googleLogin.cbRes.status).toBe(302);
      expect(googleLogin.cbRes.headers.get("Location")).toBe("/weekly/001-everyday-ai-tools");

      const usersCount = sqlite.prepare("SELECT COUNT(*) AS cnt FROM users").get() as {
        cnt: number;
      };
      const identitiesCount = sqlite
        .prepare("SELECT COUNT(*) AS cnt FROM oauth_identities")
        .get() as { cnt: number };
      expect(usersCount.cnt).toBe(2);
      expect(identitiesCount.cnt).toBe(2);

      // 5. GET /api/auth/me returns Cache-Control: no-store and matches ws-client probeOptionalAuthUser
      const meRes = await handleAuthMeGet(
        new Request("https://jsonlee12138.com/api/auth/me", {
          headers: { Cookie: googleLogin.sessionCookiePair },
        }),
        env,
      );
      expect(meRes.status).toBe(200);
      expect(meRes.headers.get("Cache-Control")).toBe("no-store");
      const meResForProbe = meRes.clone();
      const meJson = (await meRes.json()) as {
        authenticated: boolean;
        user: { id: string; displayName: string; avatarUrl: string | null; provider: string };
      };
      expect(meJson.authenticated).toBe(true);
      expect(meJson.user.displayName).toBe("Json Google");
      expect(meJson.user.provider).toBe("google");

      const probed = await probeOptionalAuthUser(async () => meResForProbe);
      expect(probed).toEqual({
        userId: meJson.user.id,
        displayName: "Json Google",
      });

      // Missing DB degrades gracefully to unauthenticated
      const noDbMe = await handleAuthMeGet(new Request("https://jsonlee12138.com/api/auth/me"), {});
      expect(noDbMe.status).toBe(200);
      expect(await noDbMe.json()).toEqual({
        authenticated: false,
        user: null,
        providers: { github: false, google: false },
        turnstileSiteKey: "",
      });

      // 6. Worker WebSocket upgrade injects X-Presence-Auth-User via resolvePresenceAuthUser
      const forwardedRequests: Request[] = [];
      const mockNamespace = {
        idFromName: vi.fn((name: string) => ({ toString: () => name }) as DurableObjectId),
        get: vi.fn(
          () =>
            ({
              fetch: vi.fn(async (req: Request) => {
                forwardedRequests.push(req);
                return new Response("ws-ok", { status: 200 });
              }),
            }) as unknown as DurableObjectStub,
        ),
      } as unknown as DurableObjectNamespace;

      const workerEnv = {
        ...env,
        CURSOR_ROOM: mockNamespace,
      } as unknown as Env;

      const wsRes = await worker.fetch(
        new Request("https://jsonlee12138.com/api/presence/ws", {
          headers: {
            Upgrade: "websocket",
            Origin: "https://jsonlee12138.com",
            Cookie: googleLogin.sessionCookiePair,
          },
        }),
        workerEnv,
        {} as ExecutionContext,
      );
      expect(wsRes.status).toBe(200);
      expect(mockNamespace.idFromName).toHaveBeenCalledWith(PRESENCE_ROOM_NAME);
      expect(forwardedRequests[0].headers.get(HEADER_PRESENCE_AUTH_USER)).toBe(
        JSON.stringify({ userId: meJson.user.id, displayName: "Json Google" }),
      );

      // 7. POST /api/auth/logout enforces Origin and revokes session in D1
      const badOriginLogout = await handleAuthLogoutPost(
        new Request("https://jsonlee12138.com/api/auth/logout", {
          method: "POST",
          headers: {
            Origin: "https://evil.com",
            Cookie: googleLogin.sessionCookiePair,
          },
        }),
        env,
      );
      expect(badOriginLogout.status).toBe(403);

      const logoutRes = await handleAuthLogoutPost(
        new Request("https://jsonlee12138.com/api/auth/logout", {
          method: "POST",
          headers: {
            Origin: "https://jsonlee12138.com",
            Cookie: googleLogin.sessionCookiePair,
          },
        }),
        env,
      );
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.headers.get("Set-Cookie")).toContain(`${SESSION_COOKIE_NAME}=;`);
      expect(logoutRes.headers.get("Set-Cookie")).toContain("Max-Age=0");

      const tokenValue = googleLogin.sessionCookiePair.split("=").slice(1).join("=");
      const tokenHash = await sha256Hex(decodeURIComponent(tokenValue));
      const sessionRow = sqlite
        .prepare("SELECT revoked_at FROM user_sessions WHERE token_hash = ?")
        .get(tokenHash) as { revoked_at: string | null };
      expect(sessionRow.revoked_at).not.toBeNull();

      // After revocation, both /api/auth/me and resolvePresenceAuthUser reject the session
      const meAfterLogout = await handleAuthMeGet(
        new Request("https://jsonlee12138.com/api/auth/me", {
          headers: { Cookie: googleLogin.sessionCookiePair },
        }),
        env,
      );
      expect(await meAfterLogout.json()).toEqual({
        authenticated: false,
        user: null,
        providers: { github: true, google: true },
        turnstileSiteKey: "0x4AAAAAAA_test_site_key",
      });

      const presenceAfterLogout = await resolvePresenceAuthUser(
        new Request("https://jsonlee12138.com/api/presence/ws", {
          headers: { Cookie: googleLogin.sessionCookiePair },
        }),
        env,
      );
      expect(presenceAfterLogout).toBeNull();

      // PKCE S256 challenge verification sanity check
      expect(await createPkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      );
    } finally {
      sqlite.close();
    }
  });

  it("renders AuthButtons, CommentForm, and UnifiedComments cleanly with zero WeChat/Douyin or direct GitHub API calls and passes SQL portability audit", () => {
    expect(collectLeafKeys(enComments)).toEqual(collectLeafKeys(zhComments));

    const messages = pickNamespaceMessages("en", "comments");
    const authHtml = renderToStaticMarkup(
      createElement(AuthButtons, {
        messages,
        user: null,
        returnTo: "/weekly/001-everyday-ai-tools",
      }),
    );
    expect(authHtml).toContain("/api/auth/github");
    expect(authHtml).toContain("/api/auth/google");
    expect(authHtml.toLowerCase()).not.toContain("wechat");
    expect(authHtml.toLowerCase()).not.toContain("douyin");

    const formHtml = renderToStaticMarkup(
      createElement(CommentForm, {
        slug: TEST_SLUG,
        locale: "en",
        messages,
        authUser: null,
        replyTo: null,
        onClearReply: () => {},
      }),
    );
    expect(formHtml).toContain('data-turnstile-unconfigured="true"');
    expect(formHtml).toContain('data-lexical-comment-editor="true"');
    expect(formHtml).toContain('data-open-visitor-profile="true"');
    expect(formHtml).not.toContain("<input");

    const unifiedHtml = renderToStaticMarkup(
      createElement(UnifiedComments, {
        slug: TEST_SLUG,
        locale: "zh",
        messages: pickNamespaceMessages("zh", "comments"),
        initialData: {
          items: [],
          meta: {
            total: 0,
            d1Count: 0,
            githubCount: 0,
            discussionUrl: null,
            githubDegraded: false,
          },
        },
      }),
    );
    expect(unifiedHtml).toContain("/api/auth/github");
    expect(unifiedHtml).not.toContain("/api/auth/google");
    expect(unifiedHtml).toContain('data-comment-form="true"');

    for (const rel of [
      "src/components/comments/AuthButtons.tsx",
      "src/components/comments/CommentForm.tsx",
      "src/components/comments/UnifiedComments.tsx",
    ]) {
      const src = readFileSync(resolve(ROOT, rel), "utf8");
      expect(src).not.toContain("giscus.app");
      expect(src).not.toContain("api.github.com");
      expect(src.toLowerCase()).not.toContain("wechat");
      expect(src.toLowerCase()).not.toContain("douyin");
    }

    for (const dirName of ["db", "security"]) {
      const dirPath = resolve(ROOT, "src/lib", dirName);
      for (const file of readdirSync(dirPath)) {
        if (!file.endsWith(".ts")) continue;
        const source = readFileSync(resolve(dirPath, file), "utf8");
        expect(auditTypeScriptDbPortability(source, `src/lib/${dirName}/${file}`)).toEqual([]);
      }
    }
  });

  it("omits non-UUID idempotency_key and placeholder remoteip from Turnstile siteverify and persists sanitized XSS-safe HTML", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);
      const capturedBodies: URLSearchParams[] = [];

      const inspectTurnstileFetch: typeof fetch = async (_input, init) => {
        capturedBodies.push(new URLSearchParams(String(init?.body ?? "")));
        return new Response(JSON.stringify({ success: true, hostname: "jsonlee12138.com" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      };

      // 1. Local dev / missing CF-Connecting-IP + client prefixed Idempotency-Key (`c_<uuid>`)
      const noIpReq = new Request("https://jsonlee12138.com/api/comments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://jsonlee12138.com",
          "Idempotency-Key": `c_${uuidv7()}`,
        },
        body: JSON.stringify({
          contentSlug: TEST_SLUG,
          locale: "en",
          body: "Hello <script>alert(1)</script> and [x](javascript:alert(1))!",
          authorName: "XSSProbe",
          turnstileToken: "valid-turnstile-token",
        }),
      });

      const res1 = await handleCommentsPost(noIpReq, env, {
        resolveTarget: async () => ({ exists: true, discussionTerm: TEST_SLUG }),
        turnstileFetch: inspectTurnstileFetch,
      });
      expect(res1.status).toBe(202);
      const created1 = (await res1.json()) as { id: string };

      expect(capturedBodies).toHaveLength(1);
      expect(capturedBodies[0].get("secret")).toBe(env.TURNSTILE_SECRET_KEY);
      expect(capturedBodies[0].get("response")).toBe("valid-turnstile-token");
      expect(capturedBodies[0].has("idempotency_key")).toBe(false);
      expect(capturedBodies[0].has("remoteip")).toBe(false);

      // Verify persisted D1 row has sanitized HTML and turnstile_verified = 1
      const persisted = sqlite
        .prepare("SELECT body_sanitized_html, turnstile_verified FROM comments WHERE id = ?")
        .get(created1.id) as { body_sanitized_html: string; turnstile_verified: number };
      expect(persisted.turnstile_verified).toBe(1);
      expect(persisted.body_sanitized_html).not.toContain("<script");
      expect(persisted.body_sanitized_html).not.toContain("<a");
      expect(persisted.body_sanitized_html).not.toContain("href=");
      expect(persisted.body_sanitized_html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

      // 2. Request with real CF-Connecting-IP passes valid IP as remoteip while still omitting non-UUID Idempotency-Key
      const withIpReq = buildCommentPostRequest({
        idempotencyKey: `c_${uuidv7()}`,
        ip: "203.0.113.42",
      });
      const res2 = await handleCommentsPost(withIpReq, env, {
        resolveTarget: async () => ({ exists: true, discussionTerm: TEST_SLUG }),
        turnstileFetch: inspectTurnstileFetch,
      });
      expect(res2.status).toBe(202);
      expect(capturedBodies).toHaveLength(2);
      expect(capturedBodies[1].get("remoteip")).toBe("203.0.113.42");
      expect(capturedBodies[1].has("idempotency_key")).toBe(false);
    } finally {
      sqlite.close();
    }
  });

  it("synchronizes PresenceWsClient auth state on login and tears down + reconnects socket on logout", async () => {
    const sockets: Array<{
      readyState: number;
      sent: string[];
      closed: Array<{ code?: number; reason?: string }>;
      emit: (type: string, event?: unknown) => void;
    }> = [];

    class MockWs {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;

      readyState = MockWs.CONNECTING;
      sent: string[] = [];
      closed: Array<{ code?: number; reason?: string }> = [];
      private readonly listeners = new Map<string, Set<(event: unknown) => void>>();

      constructor() {
        sockets.push(this);
      }

      addEventListener(type: string, cb: (event: unknown) => void): void {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type)!.add(cb);
      }

      send(data: string): void {
        this.sent.push(data);
      }

      close(code?: number, reason?: string): void {
        this.readyState = MockWs.CLOSED;
        this.closed.push({ code, reason });
      }

      emit(type: string, event: unknown = {}): void {
        for (const cb of this.listeners.get(type) ?? []) {
          cb(event);
        }
      }
    }

    vi.stubGlobal("window", {
      location: { protocol: "https:", host: "jsonlee12138.com", pathname: "/" },
      innerWidth: 1280,
      innerHeight: 720,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      documentElement: { lang: "en" },
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("navigator", { userAgent: "Macintosh; Intel Mac OS X 14_5" });
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    vi.stubGlobal("WebSocket", MockWs);
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(JSON.stringify({ authenticated: false, user: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    try {
      const client = new PresenceWsClient();
      client.start();
      expect(sockets).toHaveLength(1);

      const firstWs = sockets[0];
      firstWs.readyState = MockWs.OPEN;
      firstWs.emit("open");
      firstWs.emit("message", {
        data: JSON.stringify({
          t: "welcome",
          self: {
            sid: "s1",
            style: 0,
            color: 0,
            name: "Mac · Owl #01",
            auth: false,
            route: "/",
            section: "home",
            x: 0.5,
            y: 0.5,
          },
          peers: [],
          onlineCount: 1,
        }),
      });

      // Login sync updates authUser, self.name, self.auth, and broadcasts pref
      client.syncAuthState({ userId: "usr_1", displayName: "JsonLee" });
      expect(client.getSnapshot().authUser).toEqual({ userId: "usr_1", displayName: "JsonLee" });
      expect(client.getSnapshot().self?.auth).toBe(true);
      expect(client.getSnapshot().self?.name).toBe("JsonLee");
      expect(firstWs.sent.some((f) => f.includes('"t":"pref"') && f.includes("JsonLee"))).toBe(
        true,
      );

      // Logout sync clears authUser & self, closes old authenticated socket, and opens a fresh anonymous socket
      client.syncAuthState(null);
      expect(client.getSnapshot().authUser).toBeNull();
      expect(client.getSnapshot().self).toBeNull();
      expect(firstWs.closed).toEqual([{ code: 1000, reason: "auth_logout" }]);
      expect(sockets).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("supports PATCH /api/auth/me profile updates, preserves custom displayName & owner role, and races fast inline moderation", async () => {
    const sqlite = createMigratedSqliteDb();
    try {
      const db = createD1Adapter(sqlite);
      const env = createBaseEnv(db);

      // Owner login (JsonLee12138 on GitHub) promotes to owner
      const ownerLogin = await performOAuthLogin({
        provider: "github",
        env,
        providerUserId: "99999",
        username: "JsonLee12138",
        displayName: "JsonLee12138",
      });
      const ownerRow = sqlite
        .prepare("SELECT role, display_name FROM users WHERE display_name = ?")
        .get("JsonLee12138") as { role: string; display_name: string };
      expect(ownerRow.role).toBe("owner");

      // Custom nickname via PATCH /api/auth/me persists across repeat OAuth logins
      const patchRes = await handleAuthMePatch(
        new Request("https://jsonlee12138.com/api/auth/me", {
          method: "PATCH",
          headers: {
            Origin: "https://jsonlee12138.com",
            "Content-Type": "application/json",
            Cookie: ownerLogin.sessionCookiePair,
          },
          body: JSON.stringify({ displayName: "Json Custom" }),
        }),
        env,
      );
      expect(patchRes.status).toBe(200);
      const patchJson = (await patchRes.json()) as { user: { displayName: string } };
      expect(patchJson.user.displayName).toBe("Json Custom");

      // Repeat login should preserve "Json Custom" instead of overwriting from OAuth profile
      const ownerRelogin = await performOAuthLogin({
        provider: "github",
        env,
        providerUserId: "99999",
        username: "JsonLee12138",
        displayName: "JsonLee12138",
      });
      const meRelogin = await handleAuthMeGet(
        new Request("https://jsonlee12138.com/api/auth/me", {
          headers: { Cookie: ownerRelogin.sessionCookiePair },
        }),
        env,
      );
      const meReloginJson = (await meRelogin.json()) as { user: { displayName: string } };
      expect(meReloginJson.user.displayName).toBe("Json Custom");

      // Owner comment auto-approved inline (201) without waiting for external LLM fetch
      const turnstile = createTurnstileOkFetch();
      const postOwner = await handleCommentsPost(
        buildCommentPostRequest({
          idempotencyKey: "owner_auto_approve_key_1234",
          cookie: ownerLogin.sessionCookiePair,
        }),
        env,
        {
          resolveTarget: async () => ({ exists: true, discussionTerm: TEST_SLUG }),
          turnstileFetch: turnstile.fetch,
          moderationOptions: {
            provider: {
              id: "workers_ai",
              version: "unused",
              moderate: async () => {
                throw new Error("Should not call AI for owner comments");
              },
            },
          },
        },
      );
      expect(postOwner.status).toBe(201);
      expect(await postOwner.json()).toMatchObject({
        status: "approved",
        moderationState: "ai_approved",
      });
    } finally {
      sqlite.close();
    }
  });
});
