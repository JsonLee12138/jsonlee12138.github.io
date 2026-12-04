import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnifiedComments } from "../src/components/comments/UnifiedComments";
import { pickNamespaceMessages } from "../src/i18n";
import { readUnifiedComments, type UnifiedComment } from "../src/lib/db/comments-read";
import {
  GITHUB_CACHE_COOLDOWN_MS,
  GITHUB_CACHE_NEGATIVE_TTL_MS,
  GITHUB_CACHE_POSITIVE_TTL_MS,
  getCachedGithubDiscussion,
} from "../src/lib/db/github-cache";
import { auditTypeScriptDbPortability } from "../src/lib/db/portability";
import { DEFAULT_GITHUB_REPO, fetchGithubDiscussion } from "../src/lib/github/discussions";
import { escapeHtml, sanitizeCommentMarkdown, sanitizeSafeUrl } from "../src/lib/security/sanitize";
import { uuidv7 } from "../src/lib/uuid7";
import enComments from "../src/locales/en/comments.json";
import zhComments from "../src/locales/zh/comments.json";
import { GET, prerender } from "../src/pages/api/comments/index";

const root = resolve(import.meta.dirname, "..");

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

/**
 * Lightweight D1Database adapter backed by real `node:sqlite` (`PRAGMA foreign_keys = ON`)
 * for end-to-end schema + SQL execution in Vitest.
 */
function createSqliteD1Adapter(db: DatabaseSync): D1Database {
  const createPrepared = (sql: string, boundArgs: unknown[] = []): D1PreparedStatement => {
    const stmt: D1PreparedStatement = {
      bind(...values: unknown[]) {
        return createPrepared(sql, values);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const row = db.prepare(sql).get(...(boundArgs as never[])) as
          | Record<string, unknown>
          | undefined;
        if (!row) return null;
        if (colName) {
          return (row[colName] ?? null) as T | null;
        }
        return row as T;
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const result = db.prepare(sql).run(...(boundArgs as never[]));
        return {
          results: [] as T[],
          success: true,
          meta: {
            duration: 0,
            size_after: 0,
            rows_read: 0,
            rows_written: Number(result.changes),
            last_row_id: Number(result.lastInsertRowid),
            changed_db: Number(result.changes) > 0,
            changes: Number(result.changes),
          },
        };
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const rows = db.prepare(sql).all(...(boundArgs as never[])) as T[];
        return {
          results: rows,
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
        };
      },
      raw: (async <T = unknown[]>(options?: { columnNames?: boolean }) => {
        const rows = db.prepare(sql).all(...(boundArgs as never[])) as Record<string, unknown>[];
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
      return createPrepared(query);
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
      db.exec(query);
      return { count: 1, duration: 0 };
    },
  } as unknown as D1Database;
}

function createMigratedSqliteD1(): { rawDb: DatabaseSync; db: D1Database } {
  const rawDb = new DatabaseSync(":memory:");
  rawDb.exec("PRAGMA foreign_keys = ON;");
  const migrationSql = readFileSync(resolve(root, "migrations/0001_initial_schema.sql"), "utf8");
  rawDb.exec(migrationSql);
  return { rawDb, db: createSqliteD1Adapter(rawDb) };
}

function createExecutionCtxTracker() {
  const pending: Promise<unknown>[] = [];
  const waitUntil = vi.fn((promise: Promise<unknown>) => {
    pending.push(Promise.resolve(promise));
  });
  return {
    ctx: { waitUntil, passThroughOnException: vi.fn() } as unknown as ExecutionContext,
    waitUntil,
    flush: async () => {
      await Promise.allSettled(pending);
    },
  };
}

describe("sanitize.ts — Zero-DOM XSS firewall and restricted Markdown", () => {
  it("escapes raw HTML entities and neutralizes script/onerror/event-handler payloads", () => {
    expect(escapeHtml(`<>&"'`)).toBe("&lt;&gt;&amp;&quot;&#39;");

    const payloads = [
      `<script>alert(1)</script>`,
      `<img src=x onerror="alert(document.cookie)">`,
      `<svg onload='alert(1)'>`,
      `<iframe src="https://evil.example"></iframe>`,
      `<a href="https://evil.com" onmouseover="alert(1)">hover</a>`,
    ];

    for (const payload of payloads) {
      const html = sanitizeCommentMarkdown(payload);
      expect(html).not.toContain("<script");
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<svg");
      expect(html).not.toContain("<iframe");
      expect(html).not.toContain("<a ");
      expect(html).toContain("&lt;");
    }
  });

  it("blocks javascript:, data:, vbscript:, and protocol-relative links", () => {
    expect(sanitizeSafeUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeSafeUrl("  JaVaScRiPt:alert(1)")).toBeNull();
    expect(sanitizeSafeUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeSafeUrl("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeSafeUrl("//evil.example/phish")).toBeNull();
    expect(sanitizeSafeUrl("https://example.com/a?x=1&y=2")).toBe("https://example.com/a?x=1&y=2");

    const jsLink = sanitizeCommentMarkdown(`[click](javascript:alert(1))`);
    expect(jsLink).not.toContain("<a ");
    expect(jsLink).not.toContain("href=");

    const dataLink = sanitizeCommentMarkdown(`[data](data:text/html,<script>alert(1)</script>)`);
    expect(dataLink).not.toContain("<a ");
    expect(dataLink).not.toContain("href=");
    expect(dataLink).not.toContain("<script>");

    const nestedAttack = sanitizeCommentMarkdown(`[x](https://a.com" onclick="alert(1))`);
    expect(nestedAttack).not.toContain("<a");
    expect(nestedAttack).not.toContain("href=");
    expect(nestedAttack).toContain("&quot;");
  });

  it("enforces rel='noopener noreferrer ugc nofollow' target='_blank' on valid https/http links", () => {
    const html = sanitizeCommentMarkdown(`Read [the guide](https://example.com/docs?a=1&b=2) now.`);
    expect(html).toContain(
      `<a href="https://example.com/docs?a=1&amp;b=2" target="_blank" rel="noopener noreferrer ugc nofollow">the guide</a>`,
    );
  });

  it("renders strictly whitelisted tags for paragraphs, breaks, bold, italic, code, pre, blockquote, ul, ol, li", () => {
    const markdown = [
      "Hello **bold** and *italic* with `inline <tag>`.",
      "Second line in same paragraph.",
      "",
      "> Quoted **wisdom**",
      "",
      "- First item",
      "- Second item",
      "",
      "1. Step one",
      "2. Step two",
      "",
      "```ts",
      "const x = '<script>alert(1)</script>';",
      "```",
    ].join("\n");

    const html = sanitizeCommentMarkdown(markdown);
    expect(html).toContain("<p>");
    expect(html).toContain("<br />");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<code>inline &lt;tag&gt;</code>");
    expect(html).toContain("<blockquote>");
    expect(html).toContain("<ul><li>First item</li><li>Second item</li></ul>");
    expect(html).toContain("<ol><li>Step one</li><li>Step two</li></ol>");
    expect(html).toContain(
      "<pre><code>const x = &#39;&lt;script&gt;alert(1)&lt;/script&gt;&#39;;</code></pre>",
    );

    const allowed = new Set([
      "p",
      "br",
      "strong",
      "em",
      "code",
      "pre",
      "blockquote",
      "ul",
      "ol",
      "li",
      "a",
    ]);
    const tagMatches = [...html.matchAll(/<\/?([a-zA-Z0-9]+)\b/g)].map((m) => m[1].toLowerCase());
    expect(tagMatches.length).toBeGreaterThan(0);
    for (const tag of tagMatches) {
      expect(allowed.has(tag)).toBe(true);
    }
  });

  it("avoids nested <a> tags inside markdown link labels and preserves &amp; in bare autolinks", () => {
    const nestedUrlLabel = sanitizeCommentMarkdown(`[see https://b.com](https://a.com)`);
    expect(nestedUrlLabel.match(/<a\b/g)).toHaveLength(1);
    expect(nestedUrlLabel).toContain(`href="https://a.com"`);

    const trailingAmp = sanitizeCommentMarkdown(`Visit https://a.com/?x=1& please`);
    expect(trailingAmp).toContain(`href="https://a.com/?x=1&amp;"`);
  });

  it("handles 50KB adversarial delimiter/link payloads in linear time (<100ms)", () => {
    const payloads = [
      "*a ".repeat(16600),
      "_a ".repeat(16600),
      "[a](".repeat(12500),
      "[a".repeat(25000),
      "`a ".repeat(16600),
    ];

    for (const payload of payloads) {
      const start = performance.now();
      const html = sanitizeCommentMarkdown(payload);
      const elapsedMs = performance.now() - start;
      expect(html.length).toBeGreaterThan(0);
      expect(elapsedMs).toBeLessThan(100);
    }
  });
});

describe("github/discussions.ts — Edge GraphQL proxy client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses DEFAULT_GITHUB_REPO, sends Authorization + AbortSignal timeout, and sanitizes comments + 2-level replies", async () => {
    expect(DEFAULT_GITHUB_REPO).toBe("JsonLee12138/jsonlee12138.github.io");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            search: {
              nodes: [
                {
                  number: 42,
                  title: "weekly/001-everyday-ai-tools",
                  url: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/42",
                  comments: {
                    nodes: [
                      {
                        id: "DC_c1",
                        url: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/42#discussioncomment-1",
                        body: `Great issue! <script>alert(1)</script> [docs](https://ruum.jsonlee12138.com)`,
                        createdAt: "2026-12-01T10:00:00.000Z",
                        updatedAt: "2026-12-01T10:00:00.000Z",
                        author: {
                          login: "octocat",
                          avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
                          url: "https://github.com/octocat",
                        },
                        replies: {
                          nodes: [
                            {
                              id: "DC_r1",
                              url: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/42#discussioncomment-2",
                              body: `Agree! [bad](javascript:alert(1))`,
                              createdAt: "2026-12-01T10:05:00.000Z",
                              updatedAt: "2026-12-01T10:05:00.000Z",
                              author: {
                                login: "alice",
                                avatarUrl: "javascript:alert(1)",
                                url: "https://github.com/alice",
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await fetchGithubDiscussion(
      {
        contentSlug: "weekly/001-everyday-ai-tools",
        discussionTerm: "weekly/001-everyday-ai-tools",
      },
      { GITHUB_TOKEN: "ghp_test_token" },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(reqUrl).toBe("https://api.github.com/graphql");
    expect((reqInit.headers as Record<string, string>).Authorization).toBe("Bearer ghp_test_token");
    expect(reqInit.signal).toBeDefined();

    expect(res.ok).toBe(true);
    expect(res.found).toBe(true);
    expect(res.discussionNumber).toBe(42);
    expect(res.discussionUrl).toBe(
      "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/42",
    );
    expect(res.comments).toHaveLength(1);
    expect(res.comments[0].source).toBe("github");
    expect(res.comments[0].viaUrl).toBe(
      "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/42#discussioncomment-1",
    );
    expect(res.comments[0].bodyHtml).not.toContain("<script>");
    expect(res.comments[0].bodyHtml).toContain(`rel="noopener noreferrer ugc nofollow"`);
    expect(res.comments[0].replies).toHaveLength(1);
    expect(res.comments[0].replies[0].authorAvatarUrl).toBeNull();
    expect(res.comments[0].replies[0].bodyHtml).not.toContain("href=");
  });

  it("degrades gracefully without throwing when GITHUB_TOKEN is missing or GitHub returns 502", async () => {
    const missingTokenRes = await fetchGithubDiscussion(
      { contentSlug: "weekly/001", discussionTerm: "weekly/001" },
      {},
    );
    expect(missingTokenRes.ok).toBe(false);
    expect(missingTokenRes.reason).toBe("missing_token");

    const errorFetch = vi.fn().mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    const errRes = await fetchGithubDiscussion(
      { contentSlug: "weekly/001", discussionTerm: "weekly/001" },
      { GITHUB_TOKEN: "ghp_test" },
      { fetchImpl: errorFetch as unknown as typeof fetch },
    );
    expect(errRes.ok).toBe(false);
    expect(errRes.comments).toEqual([]);
  });
});

describe("db/github-cache.ts & db/comments-read.ts — SWR cache, D1 fusion & portability", () => {
  it("audits src/lib/db/*.ts with zero SQLite-only portability violations", () => {
    for (const rel of ["src/lib/db/github-cache.ts", "src/lib/db/comments-read.ts"]) {
      const source = readFileSync(resolve(root, rel), "utf8");
      expect(auditTypeScriptDbPortability(source, rel)).toEqual([]);
    }
  });

  it("caches found discussion for 5m TTL and missing discussion negatively for 10m TTL", async () => {
    const { rawDb, db } = createMigratedSqliteD1();
    try {
      const baseNow = Date.parse("2026-12-04T12:00:00.000Z");
      const hitFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              search: {
                nodes: [
                  {
                    number: 7,
                    title: "weekly/001",
                    url: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/7",
                    comments: { nodes: [] },
                  },
                ],
              },
            },
          }),
          { status: 200 },
        ),
      );

      const first = await getCachedGithubDiscussion(
        db,
        { contentSlug: "weekly/001", discussionTerm: "weekly/001" },
        { GITHUB_TOKEN: "tok" },
        { nowMs: () => baseNow, fetchImpl: hitFetch as unknown as typeof fetch },
      );

      expect(first.githubDegraded).toBe(false);
      expect(first.discussionUrl).toBe(
        "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/7",
      );
      expect(hitFetch).toHaveBeenCalledTimes(1);

      const hitRow = rawDb
        .prepare(
          "SELECT discussion_number, fetched_at, expires_at FROM github_discussion_cache WHERE content_slug = ?",
        )
        .get("weekly/001") as { discussion_number: number; fetched_at: string; expires_at: string };
      expect(hitRow.discussion_number).toBe(7);
      expect(Date.parse(hitRow.expires_at) - Date.parse(hitRow.fetched_at)).toBe(
        GITHUB_CACHE_POSITIVE_TTL_MS,
      );

      // Fresh read within 5m does NOT call fetch again
      await getCachedGithubDiscussion(
        db,
        { contentSlug: "weekly/001", discussionTerm: "weekly/001" },
        { GITHUB_TOKEN: "tok" },
        { nowMs: () => baseNow + 60_000, fetchImpl: hitFetch as unknown as typeof fetch },
      );
      expect(hitFetch).toHaveBeenCalledTimes(1);

      // Missing discussion writes 10-minute negative cache
      const missFetch = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ data: { search: { nodes: [] } } }), { status: 200 }),
        );

      const missing = await getCachedGithubDiscussion(
        db,
        { contentSlug: "essays/no-thread", discussionTerm: "essays/no-thread" },
        { GITHUB_TOKEN: "tok" },
        { nowMs: () => baseNow, fetchImpl: missFetch as unknown as typeof fetch },
      );
      expect(missing.discussionUrl).toBeNull();
      expect(missing.githubDegraded).toBe(false);
      expect(missFetch).toHaveBeenCalledTimes(1);

      const negRow = rawDb
        .prepare(
          "SELECT discussion_number, fetched_at, expires_at FROM github_discussion_cache WHERE content_slug = ?",
        )
        .get("essays/no-thread") as {
        discussion_number: number | null;
        fetched_at: string;
        expires_at: string;
      };
      expect(negRow.discussion_number).toBeNull();
      expect(Date.parse(negRow.expires_at) - Date.parse(negRow.fetched_at)).toBe(
        GITHUB_CACHE_NEGATIVE_TTL_MS,
      );

      // Subsequent read at 6m still hits negative cache (no stampede)
      await getCachedGithubDiscussion(
        db,
        { contentSlug: "essays/no-thread", discussionTerm: "essays/no-thread" },
        { GITHUB_TOKEN: "tok" },
        { nowMs: () => baseNow + 6 * 60_000, fetchImpl: missFetch as unknown as typeof fetch },
      );
      expect(missFetch).toHaveBeenCalledTimes(1);
    } finally {
      rawDb.close();
    }
  });

  it("enforces 60s cooldown, triggers ctx.waitUntil SWR refresh, and degrades gracefully on GitHub failure", async () => {
    const { rawDb, db } = createMigratedSqliteD1();
    try {
      const baseNow = Date.parse("2026-12-04T12:00:00.000Z");
      const snapshotComments: UnifiedComment[] = [
        {
          id: "gh:DC_snap",
          source: "github",
          authorType: "github",
          authorName: "cached_user",
          authorAvatarUrl: null,
          authorUrl: null,
          bodyHtml: "<p>Cached snapshot</p>",
          viaUrl: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/9#c1",
          createdAt: "2026-12-04T11:00:00.000Z",
          updatedAt: "2026-12-04T11:00:00.000Z",
          replies: [],
        },
      ];

      // Seed expired cache row where fetched_at was only 30s ago (inside 60s cooldown)
      rawDb
        .prepare(
          `INSERT INTO github_discussion_cache (
            id, content_slug, discussion_term, discussion_number, discussion_url,
            comments_json, etag, fetched_at, expires_at, updated_at
          ) VALUES (?, 'weekly/swr', 'weekly/swr', 9, 'https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/9', ?, NULL, ?, ?, ?)`,
        )
        .run(
          uuidv7(),
          JSON.stringify(snapshotComments),
          new Date(baseNow - 30_000).toISOString(),
          new Date(baseNow - 1_000).toISOString(),
          new Date(baseNow - 30_000).toISOString(),
        );

      const tracker1 = createExecutionCtxTracker();
      const swrFetch = vi.fn().mockResolvedValue(new Response("Upstream Down", { status: 503 }));

      // Inside 60s cooldown: must NOT trigger waitUntil refresh
      const insideCooldown = await getCachedGithubDiscussion(
        db,
        { contentSlug: "weekly/swr", discussionTerm: "weekly/swr" },
        { GITHUB_TOKEN: "tok" },
        {
          ctx: tracker1.ctx,
          nowMs: () => baseNow,
          fetchImpl: swrFetch as unknown as typeof fetch,
        },
      );
      expect(tracker1.waitUntil).not.toHaveBeenCalled();
      expect(swrFetch).not.toHaveBeenCalled();
      expect(insideCooldown.comments).toHaveLength(1);

      // Past 60s cooldown: triggers ctx.waitUntil() background refresh, immediately returns stale snapshot
      const tracker2 = createExecutionCtxTracker();
      const pastCooldownAt = baseNow + GITHUB_CACHE_COOLDOWN_MS + 1_000;
      const staleHit = await getCachedGithubDiscussion(
        db,
        { contentSlug: "weekly/swr", discussionTerm: "weekly/swr" },
        { GITHUB_TOKEN: "tok" },
        {
          ctx: tracker2.ctx,
          nowMs: () => pastCooldownAt,
          fetchImpl: swrFetch as unknown as typeof fetch,
        },
      );
      expect(tracker2.waitUntil).toHaveBeenCalledTimes(1);
      expect(staleHit.comments).toHaveLength(1);
      await tracker2.flush();
      expect(swrFetch).toHaveBeenCalledTimes(1);

      // Because background GitHub refresh failed, next read returns preserved snapshot + githubDegraded: true (never 500!)
      const degradedRead = await getCachedGithubDiscussion(
        db,
        { contentSlug: "weekly/swr", discussionTerm: "weekly/swr" },
        { GITHUB_TOKEN: "tok" },
        {
          nowMs: () => pastCooldownAt + 5_000,
          fetchImpl: swrFetch as unknown as typeof fetch,
        },
      );
      expect(degradedRead.githubDegraded).toBe(true);
      expect(degradedRead.comments).toHaveLength(1);
      expect(degradedRead.comments[0].authorName).toBe("cached_user");
    } finally {
      rawDb.close();
    }
  });

  it("coalesces concurrent cold-miss fetches, persists 60s failure cooldown, and survives malformed cached JSON without hiding D1 comments", async () => {
    const { rawDb, db } = createMigratedSqliteD1();
    try {
      const baseNow = Date.parse("2026-12-04T14:00:00.000Z");
      const failingFetch = vi
        .fn()
        .mockImplementation(async () => new Response("Service Unavailable", { status: 503 }));

      // Two concurrent cold-cache misses share a single upstream fetch and persist a 60s cooldown
      const [missA, missB] = await Promise.all([
        getCachedGithubDiscussion(
          db,
          { contentSlug: "weekly/cold-fail", discussionTerm: "weekly/cold-fail" },
          { GITHUB_TOKEN: "tok" },
          { nowMs: () => baseNow, fetchImpl: failingFetch as unknown as typeof fetch },
        ),
        getCachedGithubDiscussion(
          db,
          { contentSlug: "weekly/cold-fail", discussionTerm: "weekly/cold-fail" },
          { GITHUB_TOKEN: "tok" },
          { nowMs: () => baseNow, fetchImpl: failingFetch as unknown as typeof fetch },
        ),
      ]);

      expect(failingFetch).toHaveBeenCalledTimes(1);
      expect(missA.githubDegraded).toBe(true);
      expect(missB.githubDegraded).toBe(true);

      // Follow-up within 60s uses persisted cooldown row (0 upstream requests)
      const tracker = createExecutionCtxTracker();
      const withinCooldown = await getCachedGithubDiscussion(
        db,
        { contentSlug: "weekly/cold-fail", discussionTerm: "weekly/cold-fail" },
        { GITHUB_TOKEN: "tok" },
        {
          ctx: tracker.ctx,
          nowMs: () => baseNow + 15_000,
          fetchImpl: failingFetch as unknown as typeof fetch,
        },
      );
      expect(withinCooldown.githubDegraded).toBe(true);
      expect(failingFetch).toHaveBeenCalledTimes(1);
      expect(tracker.waitUntil).not.toHaveBeenCalled();

      // Malformed cached row (missing `replies` array + unsafe `discussion_url`) must not blank healthy D1 comments
      const d1Id = uuidv7();
      rawDb
        .prepare(
          `INSERT INTO comments (
            id, content_slug, content_type, locale, parent_id, user_id,
            author_type, author_name, body_markdown, body_sanitized_html,
            status, moderation_state, ip_hash, turnstile_verified, idempotency_key,
            created_at, updated_at
          ) VALUES (?, 'weekly/corrupt-cache', 'weekly', 'en', NULL, NULL, 'anonymous', 'HealthyUser', 'Still visible', '<p>Still visible</p>', 'approved', 'ai_approved', 'ip-h', 1, 'idem-corrupt-1', ?, ?)`,
        )
        .run(d1Id, "2026-12-04T13:00:00.000Z", "2026-12-04T13:00:00.000Z");

      rawDb
        .prepare(
          `INSERT INTO github_discussion_cache (
            id, content_slug, discussion_term, discussion_number, discussion_url,
            comments_json, etag, fetched_at, expires_at, updated_at
          ) VALUES (?, 'weekly/corrupt-cache', 'weekly/corrupt-cache', 12, 'javascript:alert(1)', ?, NULL, ?, ?, ?)`,
        )
        .run(
          uuidv7(),
          JSON.stringify([
            {
              id: "gh:no-replies",
              source: "github",
              authorType: "github",
              authorName: "partial_gh",
              bodyHtml: "<p>Partial</p>",
              createdAt: "2026-12-04T13:10:00.000Z",
            },
          ]),
          "2026-12-04T14:00:00.000Z",
          "2026-12-04T14:05:00.000Z",
          "2026-12-04T14:00:00.000Z",
        );

      const fused = await readUnifiedComments(
        { slug: "weekly/corrupt-cache", discussionTerm: "weekly/corrupt-cache" },
        { DB: db, GITHUB_TOKEN: "tok" },
        { nowMs: () => baseNow + 1_000 },
      );
      expect(fused.items.map((i) => i.authorName)).toEqual(["HealthyUser", "partial_gh"]);
      expect(fused.items[1].replies).toEqual([]);
      expect(fused.meta.discussionUrl).toBeNull();
      expect(fused.meta.d1Count).toBe(1);
    } finally {
      rawDb.close();
    }
  });

  it("fuses approved non-deleted D1 comments with GitHub cache chronologically and caps depth at 2", async () => {
    const { rawDb, db } = createMigratedSqliteD1();
    try {
      const now = "2026-12-04T12:00:00.000Z";
      const rootD1 = uuidv7();
      const replyLvl2 = uuidv7();
      const replyLvl3 = uuidv7();
      const pendingId = uuidv7();
      const rejectedId = uuidv7();
      const softDeletedId = uuidv7();

      const insertComment = rawDb.prepare(`
        INSERT INTO comments (
          id, content_slug, content_type, locale, parent_id, user_id,
          author_type, author_name, body_markdown, body_sanitized_html,
          status, moderation_state, ip_hash, turnstile_verified, idempotency_key,
          created_at, updated_at, deleted_at
        ) VALUES (?, 'weekly/fusion', 'weekly', 'en', ?, NULL, 'anonymous', ?, ?, ?, ?, ?, 'secret-ip-hash', 1, ?, ?, ?, ?)
      `);

      insertComment.run(
        rootD1,
        null,
        "D1Root",
        "First",
        "<p>First</p>",
        "approved",
        "ai_approved",
        "idem-1",
        "2026-12-04T10:00:00.000Z",
        now,
        null,
      );
      insertComment.run(
        replyLvl2,
        rootD1,
        "D1Reply2",
        "Second level",
        "<p>Second level</p>",
        "approved",
        "ai_approved",
        "idem-2",
        "2026-12-04T10:10:00.000Z",
        now,
        null,
      );
      insertComment.run(
        replyLvl3,
        replyLvl2,
        "D1Reply3",
        "Third level flattened",
        "<p>Third level flattened</p>",
        "approved",
        "human_approved",
        "idem-3",
        "2026-12-04T10:20:00.000Z",
        now,
        null,
      );
      insertComment.run(
        pendingId,
        null,
        "PendingUser",
        "Pending",
        "<p>Pending</p>",
        "pending",
        "queued",
        "idem-4",
        "2026-12-04T10:30:00.000Z",
        now,
        null,
      );
      insertComment.run(
        rejectedId,
        null,
        "SpamUser",
        "Spam",
        "<p>Spam</p>",
        "rejected",
        "ai_rejected",
        "idem-5",
        "2026-12-04T10:40:00.000Z",
        now,
        null,
      );
      insertComment.run(
        softDeletedId,
        null,
        "DeletedUser",
        "Deleted",
        "<p>Deleted</p>",
        "approved",
        "human_deleted",
        "idem-6",
        "2026-12-04T10:50:00.000Z",
        now,
        "2026-12-04T11:00:00.000Z",
      );

      const ghComments: UnifiedComment[] = [
        {
          id: "gh:DC_mid",
          source: "github",
          authorType: "github",
          authorName: "gh_early",
          authorAvatarUrl: null,
          authorUrl: "https://github.com/gh_early",
          bodyHtml: "<p>Between root and late</p>",
          viaUrl: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/11#c1",
          createdAt: "2026-12-04T09:50:00.000Z",
          updatedAt: "2026-12-04T09:50:00.000Z",
          replies: [],
        },
      ];

      rawDb
        .prepare(
          `INSERT INTO github_discussion_cache (
            id, content_slug, discussion_term, discussion_number, discussion_url,
            comments_json, etag, fetched_at, expires_at, updated_at
          ) VALUES (?, 'weekly/fusion', 'weekly/fusion', 11, 'https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/11', ?, NULL, ?, ?, ?)`,
        )
        .run(
          uuidv7(),
          JSON.stringify(ghComments),
          "2026-12-04T12:00:00.000Z",
          "2026-12-04T12:05:00.000Z",
          "2026-12-04T12:00:00.000Z",
        );

      const res = await readUnifiedComments(
        {
          slug: "weekly/fusion",
          discussionTerm: "weekly/fusion",
        },
        { DB: db, GITHUB_TOKEN: "tok" },
        { nowMs: () => Date.parse("2026-12-04T12:01:00.000Z") },
      );

      expect(res.meta.d1Count).toBe(3);
      expect(res.meta.githubCount).toBe(1);
      expect(res.meta.total).toBe(4);
      expect(res.meta.githubDegraded).toBe(false);
      expect(res.items.map((i) => i.authorName)).toEqual(["gh_early", "D1Root"]);
      expect(res.items[1].replies.map((r) => r.authorName)).toEqual(["D1Reply2", "D1Reply3"]);

      const serialized = JSON.stringify(res);
      expect(serialized).not.toContain("secret-ip-hash");
      expect(serialized).not.toContain("PendingUser");
      expect(serialized).not.toContain("SpamUser");
      expect(serialized).not.toContain("DeletedUser");
    } finally {
      rawDb.close();
    }
  });
});

describe("GET /api/comments route contract", () => {
  it("exports prerender = false and enforces Cache-Control: no-store without caches.default", async () => {
    expect(prerender).toBe(false);
    const routeSrc = readFileSync(resolve(root, "src/pages/api/comments/index.ts"), "utf8");
    expect(routeSrc).not.toContain("caches.default");

    const badRes = await GET({
      request: new Request("https://jsonlee12138.com/api/comments?slug=../etc/passwd"),
      locals: {},
    } as unknown as Parameters<typeof GET>[0]);
    expect(badRes.status).toBe(400);
    expect(badRes.headers.get("Cache-Control")).toBe("no-store");

    const missingSlugRes = await GET({
      request: new Request("https://jsonlee12138.com/api/comments"),
      locals: {},
    } as unknown as Parameters<typeof GET>[0]);
    expect(missingSlugRes.status).toBe(400);

    // Local preview without env.DB degrades gracefully to 200
    const noDbRes = await GET({
      request: new Request(
        "https://jsonlee12138.com/api/comments?slug=weekly/001-everyday-ai-tools",
      ),
      locals: {},
    } as unknown as Parameters<typeof GET>[0]);
    expect(noDbRes.status).toBe(200);
    expect(noDbRes.headers.get("Cache-Control")).toBe("no-store");
    const noDbBody = (await noDbRes.json()) as {
      items: unknown[];
      meta: { total: number; githubDegraded: boolean };
    };
    expect(noDbBody.items).toEqual([]);
    expect(noDbBody.meta.total).toBe(0);
    expect(noDbBody.meta.githubDegraded).toBe(true);

    // Full end-to-end API route with migrated SQLite DB + D1 + GitHub cache
    const { rawDb, db } = createMigratedSqliteD1();
    try {
      const now = "2026-12-04T12:00:00.000Z";
      rawDb
        .prepare(
          `INSERT INTO comments (
            id, content_slug, content_type, locale, parent_id, user_id,
            author_type, author_name, body_markdown, body_sanitized_html,
            status, moderation_state, ip_hash, turnstile_verified, idempotency_key,
            created_at, updated_at
          ) VALUES (?, 'essays/quiet-everyday-ai', 'essays', 'en', NULL, NULL, 'anonymous', 'Ada', 'Nice', '<p>Nice</p>', 'approved', 'ai_approved', 'ip-h', 1, 'idem-api-1', ?, ?)`,
        )
        .run(uuidv7(), now, now);

      const tracker = createExecutionCtxTracker();
      const apiRes = await GET({
        request: new Request("https://jsonlee12138.com/api/comments?slug=essays/quiet-everyday-ai"),
        locals: { env: { DB: db }, cfContext: tracker.ctx },
      } as unknown as Parameters<typeof GET>[0]);

      expect(apiRes.status).toBe(200);
      expect(apiRes.headers.get("Cache-Control")).toBe("no-store");
      const apiBody = (await apiRes.json()) as {
        items: UnifiedComment[];
        meta: { total: number; d1Count: number; githubCount: number; githubDegraded: boolean };
      };
      expect(apiBody.items).toHaveLength(1);
      expect(apiBody.items[0].authorName).toBe("Ada");
      expect(apiBody.meta.d1Count).toBe(1);
      expect(apiBody.meta.total).toBe(1);
      expect(apiBody.meta.githubDegraded).toBe(true);

      // Untrusted ?term= query parameter cannot poison or overwrite server discussion_term,
      // and unknown slugs are rejected with 404 when content metadata is resolved.
      rawDb
        .prepare(
          `INSERT INTO github_discussion_cache (
            id, content_slug, discussion_term, discussion_number, discussion_url,
            comments_json, etag, fetched_at, expires_at, updated_at
          ) VALUES (?, 'essays/quiet-everyday-ai', 'trusted-server-term', 5, 'https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/5', '[]', NULL, ?, ?, ?)`,
        )
        .run(
          uuidv7(),
          "2020-01-01T00:00:00.000Z",
          "2020-01-01T00:05:00.000Z",
          "2020-01-01T00:00:00.000Z",
        );

      const forgedRes = await GET({
        request: new Request(
          "https://jsonlee12138.com/api/comments?slug=essays/quiet-everyday-ai&term=attacker/poison",
        ),
        locals: {
          env: { DB: db },
          resolveContentTarget: async (slug: string) =>
            slug === "essays/quiet-everyday-ai"
              ? { exists: true, discussionTerm: "trusted-server-term" }
              : { exists: false, discussionTerm: slug },
        },
      } as unknown as Parameters<typeof GET>[0]);
      expect(forgedRes.status).toBe(200);
      const cachedRow = rawDb
        .prepare("SELECT discussion_term FROM github_discussion_cache WHERE content_slug = ?")
        .get("essays/quiet-everyday-ai") as { discussion_term: string };
      expect(cachedRow.discussion_term).toBe("trusted-server-term");

      const unknownRes = await GET({
        request: new Request("https://jsonlee12138.com/api/comments?slug=weekly/fake-flood-999"),
        locals: {
          env: { DB: db },
          resolveContentTarget: async () => ({
            exists: false,
            discussionTerm: "weekly/fake-flood-999",
          }),
        },
      } as unknown as Parameters<typeof GET>[0]);
      expect(unknownRes.status).toBe(404);
      expect(unknownRes.headers.get("Cache-Control")).toBe("no-store");
    } finally {
      rawDb.close();
    }
  });
});

describe("UnifiedComments.tsx & i18n parity", () => {
  it("keeps en/zh comments.json keys in parity and ensures browser makes zero direct GitHub/Giscus calls", () => {
    expect(collectLeafKeys(enComments)).toEqual(collectLeafKeys(zhComments));
    const componentSrc = readFileSync(
      resolve(root, "src/components/comments/UnifiedComments.tsx"),
      "utf8",
    );
    expect(componentSrc).not.toContain("giscus.app");
    expect(componentSrc).not.toContain("api.github.com");
    expect(componentSrc).toContain("/api/comments");
  });

  it("renders fused D1 + GitHub comments with monospace via GitHub badge, 2-layer replies, degraded notice, and JSO-434 slots", () => {
    const messages = pickNamespaceMessages("en", "comments");
    const html = renderToStaticMarkup(
      createElement(UnifiedComments, {
        slug: "weekly/001-everyday-ai-tools",
        locale: "en",
        messages,
        authSlot: createElement("div", { "data-test-auth": "ready" }, "Auth Slot"),
        composerSlot: createElement("div", { "data-test-composer": "ready" }, "Composer Slot"),
        initialData: {
          items: [
            {
              id: "gh:DC_1",
              source: "github",
              authorType: "github",
              authorName: "octocat",
              authorAvatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
              authorUrl: "https://github.com/octocat",
              bodyHtml: "<p>Loved the local-first picks.</p>",
              viaUrl: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/5#c1",
              createdAt: "2026-12-04T10:00:00.000Z",
              updatedAt: "2026-12-04T10:00:00.000Z",
              replies: [
                {
                  id: "d1-reply-1",
                  source: "d1",
                  authorType: "anonymous",
                  authorName: "Reader",
                  authorAvatarUrl: null,
                  authorUrl: null,
                  bodyHtml: "<p>Same here!</p>",
                  viaUrl: null,
                  createdAt: "2026-12-04T10:05:00.000Z",
                  updatedAt: "2026-12-04T10:05:00.000Z",
                },
              ],
            },
          ],
          meta: {
            total: 2,
            d1Count: 1,
            githubCount: 1,
            discussionUrl: "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/5",
            githubDegraded: true,
          },
        },
      }),
    );

    expect(html).toContain("via GitHub");
    expect(html).toContain(
      'href="https://github.com/JsonLee12138/jsonlee12138.github.io/discussions/5#c1"',
    );
    expect(html).toContain("Loved the local-first picks.");
    expect(html).toContain("Same here!");
    expect(html).toContain('data-comment-degraded="true"');
    expect(html).toContain('data-test-auth="ready"');
    expect(html).toContain('data-test-composer="ready"');

    // Empty state & Chinese locale rendering
    const zhEmptyHtml = renderToStaticMarkup(
      createElement(UnifiedComments, {
        slug: "essays/quiet-everyday-ai",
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
    expect(zhEmptyHtml).toContain("暂无评论");
    expect(zhEmptyHtml).not.toContain('data-comment-degraded="true"');
  });
});
