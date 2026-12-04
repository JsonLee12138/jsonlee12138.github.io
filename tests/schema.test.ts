import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { type BlogEnv, type ModerationProvider, requireDatabase } from "../src/lib/db/env";
import {
  assertPortableSql,
  auditSqlPortability,
  auditTypeScriptDbPortability,
} from "../src/lib/db/portability";
import { uuidv7 } from "../src/lib/uuid7";

const root = resolve(import.meta.dirname, "..");
const migrationsDir = resolve(root, "migrations");
const dbLibDir = resolve(root, "src/lib/db");

const EXPECTED_TABLES = [
  "users",
  "oauth_identities",
  "user_sessions",
  "comments",
  "moderation_jobs",
  "moderation_action_tokens",
  "github_discussion_cache",
  "audit_logs",
  "rate_limit_windows",
] as const;

const EXPECTED_INDEXES = [
  "idx_oauth_user_id",
  "idx_user_sessions_user_active",
  "idx_comments_slug_status_created",
  "idx_comments_moderation_queue",
  "idx_comments_parent_id",
  "idx_mod_jobs_comment_created",
  "idx_mod_tokens_comment_action",
  "idx_mod_tokens_claim",
  "idx_mod_tokens_expires",
  "idx_gh_cache_expires",
  "idx_audit_target",
  "idx_rate_limit_expires",
] as const;

function collectTsFiles(dir: string, prefix = ""): Array<{ fullPath: string; relPath: string }> {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const results: Array<{ fullPath: string; relPath: string }> = [];

  for (const entry of entries) {
    const fullPath = resolve(dir, entry.name);
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath, relPath));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      results.push({ fullPath, relPath });
    }
  }

  return results;
}

function createMigratedDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const sql = readFileSync(resolve(migrationsDir, "0001_initial_schema.sql"), "utf8");
  db.exec(sql);
  return db;
}

describe("ANSI-SQL portability audit", () => {
  it("audits all migrations/*.sql files with zero forbidden SQLite-only syntax", () => {
    const sqlFiles = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    expect(sqlFiles.length).toBeGreaterThan(0);

    for (const file of sqlFiles) {
      const content = readFileSync(resolve(migrationsDir, file), "utf8");
      expect(auditSqlPortability(content, `migrations/${file}`)).toEqual([]);
      expect(() => assertPortableSql(content, `migrations/${file}`)).not.toThrow();
    }
  });

  it("recursively audits all src/lib/db/**/*.ts files with zero forbidden SQLite-only syntax", () => {
    const tsFiles = collectTsFiles(dbLibDir);
    const relPaths = tsFiles.map((entry) => entry.relPath);
    expect(relPaths).toContain("portability.ts");
    expect(relPaths).toContain("env.ts");

    for (const entry of tsFiles) {
      const content = readFileSync(entry.fullPath, "utf8");
      expect(auditTypeScriptDbPortability(content, `src/lib/db/${entry.relPath}`)).toEqual([]);
    }
  });

  it("catches AUTOINCREMENT, ROWID, GLOB, MATCH, INSERT OR REPLACE, and REPLACE INTO in SQL", () => {
    const badSql = `
      CREATE TABLE bad (id INTEGER PRIMARY KEY AUTOINCREMENT);
      SELECT rowid, _rowid_ FROM bad WHERE slug GLOB 'weekly/*' AND body MATCH 'astro';
      INSERT OR REPLACE INTO bad (id) VALUES (1);
      REPLACE INTO bad (id) VALUES (2);
    `;
    const violations = auditSqlPortability(badSql, "bad.sql");
    const rules = violations.map((v) => v.rule);

    expect(rules).toContain("AUTOINCREMENT");
    expect(rules).toContain("ROWID");
    expect(rules).toContain("GLOB");
    expect(rules).toContain("MATCH");
    expect(rules.filter((r) => r === "INSERT_OR_REPLACE")).toHaveLength(2);
    expect(() => assertPortableSql(badSql, "bad.sql")).toThrow(
      /Non-portable SQLite-specific syntax detected/,
    );
  });

  it("catches escaped newlines/tabs and REPLACE INTO in TS DB modules while reporting accurate lines", () => {
    const sampleTs = [
      "// Line 1: comment mentioning AUTOINCREMENT, ROWID, GLOB, MATCH, INSERT OR REPLACE",
      "const extracted = 'hello'.match(/^hello$/);",
      "const err1 = 'Token does not match where expected';",
      "const err2 = 'Invalid glob pattern having spaces';",
      "export function badQueries(db: { prepare: (q: string) => unknown }, col: string) {",
      '  db.prepare("CREATE TABLE bad (id INTEGER PRIMARY KEY AUTOINCREMENT)");',
      '  db.prepare("SELECT\\nrowid FROM users");',
      '  db.prepare("SELECT\\trowid FROM users");',
      '  db.prepare("INSERT\\nOR\\nREPLACE INTO users (id) VALUES (?)");',
      '  db.prepare("REPLACE INTO rate_limit_windows (id) VALUES (?)");',
      '  db.prepare("SELECT * FROM users\\n-- note\\nWHERE id GLOB ?");',
      "  db.prepare(`SELECT ${",
      "    col",
      "  } FROM comments WHERE body MATCH @query`);",
      "  return extracted ?? err1 ?? err2;",
      "}",
    ].join("\n");

    const violations = auditTypeScriptDbPortability(sampleTs, "sample.ts");

    expect(violations.map((v) => ({ line: v.line, rule: v.rule }))).toEqual([
      { line: 6, rule: "AUTOINCREMENT" },
      { line: 7, rule: "ROWID" },
      { line: 8, rule: "ROWID" },
      { line: 9, rule: "INSERT_OR_REPLACE" },
      { line: 10, rule: "INSERT_OR_REPLACE" },
      { line: 11, rule: "GLOB" },
      { line: 14, rule: "MATCH" },
    ]);
  });

  it("ignores SQL comments, SQL string literals, ANSI REPLACE(), and non-SQL English error strings", () => {
    const safeSql = `
      -- Forbidden keywords in comment: AUTOINCREMENT ROWID GLOB MATCH INSERT OR REPLACE REPLACE INTO
      /* Multi-line comment: AUTOINCREMENT INSERT OR REPLACE */
      CREATE TABLE safe_check (
        id TEXT PRIMARY KEY,
        note TEXT NOT NULL DEFAULT 'match glob rowid'
      );
      SELECT REPLACE('hello-world', '-', '_') FROM safe_check;
    `;
    expect(auditSqlPortability(safeSql, "safe.sql")).toEqual([]);

    const safeTs = `
      export function checkInput(token: string) {
        if (!token.match(/^[a-z]+$/)) {
          throw new Error("Token does not match where expected");
        }
        throw new Error("Invalid glob pattern having spaces");
      }
    `;
    expect(auditTypeScriptDbPortability(safeTs, "safe.ts")).toEqual([]);
  });
});

describe("D1 9-table schema integration on real SQLite (PRAGMA foreign_keys = ON)", () => {
  it("creates all 9 core tables and all 12 named indexes", () => {
    const db = createMigratedDb();
    try {
      const fkRow = db.prepare("PRAGMA foreign_keys;").get() as { foreign_keys: number };
      expect(fkRow.foreign_keys).toBe(1);

      const tables = (
        db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
          )
          .all() as Array<{ name: string }>
      ).map((r) => r.name);

      expect(tables).toHaveLength(9);
      for (const expected of EXPECTED_TABLES) {
        expect(tables).toContain(expected);
      }

      const indexes = (
        db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
          )
          .all() as Array<{ name: string }>
      ).map((r) => r.name);

      for (const expected of EXPECTED_INDEXES) {
        expect(indexes).toContain(expected);
      }
    } finally {
      db.close();
    }
  });

  it("enforces foreign key rejections, cascades, and ON DELETE SET NULL semantics", () => {
    const db = createMigratedDb();
    try {
      const now = "2026-12-04T12:00:00.000Z";
      const userId = uuidv7();
      const oauthId = uuidv7();
      const sessionId = uuidv7();
      const parentCommentId = uuidv7();
      const childCommentId = uuidv7();
      const jobId = uuidv7();
      const tokenId = uuidv7();

      // Invalid FK must fail
      expect(() =>
        db
          .prepare(
            "INSERT INTO oauth_identities (id, user_id, provider, provider_user_id, created_at, updated_at) VALUES (?, ?, 'github', 'gh-1', ?, ?)",
          )
          .run(uuidv7(), uuidv7(), now, now),
      ).toThrow();

      expect(() =>
        db
          .prepare(
            "INSERT INTO moderation_jobs (id, comment_id, provider, provider_version, decision, latency_ms, created_at) VALUES (?, ?, 'openai_compatible', 'v1', 'APPROVE', 120, ?)",
          )
          .run(uuidv7(), uuidv7(), now),
      ).toThrow();

      // Insert valid user, oauth identity, session, parent + child comments, job, and token
      db.prepare(
        "INSERT INTO users (id, display_name, role, created_at, updated_at) VALUES (?, 'Json', 'reader', ?, ?)",
      ).run(userId, now, now);

      db.prepare(
        "INSERT INTO oauth_identities (id, user_id, provider, provider_user_id, provider_username, created_at, updated_at) VALUES (?, ?, 'github', '12345', 'JsonLee12138', ?, ?)",
      ).run(oauthId, userId, now, now);

      db.prepare(
        "INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, 'hash-sess-1', '2027-01-01T00:00:00.000Z', ?)",
      ).run(sessionId, userId, now);

      db.prepare(
        `INSERT INTO comments (
          id, content_slug, content_type, locale, parent_id, user_id,
          author_type, author_name, body_markdown, body_sanitized_html,
          status, moderation_state, ip_hash, turnstile_verified, idempotency_key,
          created_at, updated_at
        ) VALUES (?, 'weekly/01', 'weekly', 'en', NULL, ?, 'github', 'Json', 'Hello', '<p>Hello</p>', 'approved', 'ai_approved', 'ip-1', 1, 'idem-parent', ?, ?)`,
      ).run(parentCommentId, userId, now, now);

      db.prepare(
        `INSERT INTO comments (
          id, content_slug, content_type, locale, parent_id, user_id,
          author_type, author_name, body_markdown, body_sanitized_html,
          ip_hash, turnstile_verified, idempotency_key, created_at, updated_at
        ) VALUES (?, 'weekly/01', 'weekly', 'en', ?, NULL, 'anonymous', 'Guest', 'Reply', '<p>Reply</p>', 'ip-2', 0, 'idem-child', ?, ?)`,
      ).run(childCommentId, parentCommentId, now, now);

      db.prepare(
        "INSERT INTO moderation_jobs (id, comment_id, provider, provider_version, decision, confidence, latency_ms, created_at) VALUES (?, ?, 'openai_compatible', 'gpt-4o-mini', 'APPROVE', 0.96, 85, ?)",
      ).run(jobId, parentCommentId, now);

      const claimId = uuidv7();
      db.prepare(
        "INSERT INTO moderation_action_tokens (id, comment_id, action, token_hash, claim_id, expires_at, created_at) VALUES (?, ?, 'approve', 'tok-hash-1', ?, '2026-12-11T12:00:00.000Z', ?)",
      ).run(tokenId, parentCommentId, claimId, now);

      // Verify claim_id column and idx_mod_tokens_claim query work
      const claimed = db
        .prepare("SELECT id, claim_id FROM moderation_action_tokens WHERE id = ? AND claim_id = ?")
        .get(tokenId, claimId) as { id: string; claim_id: string };
      expect(claimed).toEqual({ id: tokenId, claim_id: claimId });

      // Deleting user cascades oauth_identities & user_sessions, sets comments.user_id to NULL
      db.prepare("DELETE FROM users WHERE id = ?").run(userId);
      expect(
        db.prepare("SELECT COUNT(*) AS c FROM oauth_identities WHERE user_id = ?").get(userId),
      ).toEqual({ c: 0 });
      expect(
        db.prepare("SELECT COUNT(*) AS c FROM user_sessions WHERE user_id = ?").get(userId),
      ).toEqual({ c: 0 });
      expect(db.prepare("SELECT user_id FROM comments WHERE id = ?").get(parentCommentId)).toEqual({
        user_id: null,
      });

      // Deleting parent comment sets child.parent_id to NULL and cascades jobs & tokens
      db.prepare("DELETE FROM comments WHERE id = ?").run(parentCommentId);
      expect(db.prepare("SELECT parent_id FROM comments WHERE id = ?").get(childCommentId)).toEqual(
        { parent_id: null },
      );
      expect(
        db
          .prepare("SELECT COUNT(*) AS c FROM moderation_jobs WHERE comment_id = ?")
          .get(parentCommentId),
      ).toEqual({ c: 0 });
      expect(
        db
          .prepare("SELECT COUNT(*) AS c FROM moderation_action_tokens WHERE comment_id = ?")
          .get(parentCommentId),
      ).toEqual({ c: 0 });
    } finally {
      db.close();
    }
  });

  it("enforces UNIQUE constraints, CHECK enum/boolean constraints, and all 4 moderation_jobs providers", () => {
    const db = createMigratedDb();
    try {
      const now = "2026-12-04T12:00:00.000Z";
      const userId = uuidv7();
      const commentId = uuidv7();

      db.prepare(
        "INSERT INTO users (id, display_name, role, created_at, updated_at) VALUES (?, 'Owner', 'owner', ?, ?)",
      ).run(userId, now, now);

      // Invalid role CHECK
      expect(() =>
        db
          .prepare(
            "INSERT INTO users (id, display_name, role, created_at, updated_at) VALUES (?, 'Bad', 'admin', ?, ?)",
          )
          .run(uuidv7(), now, now),
      ).toThrow();

      // Unique oauth_identities (provider, provider_user_id)
      db.prepare(
        "INSERT INTO oauth_identities (id, user_id, provider, provider_user_id, created_at, updated_at) VALUES (?, ?, 'google', 'g-1', ?, ?)",
      ).run(uuidv7(), userId, now, now);
      expect(() =>
        db
          .prepare(
            "INSERT INTO oauth_identities (id, user_id, provider, provider_user_id, created_at, updated_at) VALUES (?, ?, 'google', 'g-1', ?, ?)",
          )
          .run(uuidv7(), userId, now, now),
      ).toThrow();

      // Unique user_sessions.token_hash
      db.prepare(
        "INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, 'sess-dup', ?, ?)",
      ).run(uuidv7(), userId, now, now);
      expect(() =>
        db
          .prepare(
            "INSERT INTO user_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, 'sess-dup', ?, ?)",
          )
          .run(uuidv7(), userId, now, now),
      ).toThrow();

      // Valid comment + CHECK constraints on turnstile_verified, status, moderation_state, locale, content_type
      db.prepare(
        `INSERT INTO comments (
          id, content_slug, content_type, locale, author_type, author_name,
          body_markdown, body_sanitized_html, ip_hash, turnstile_verified,
          idempotency_key, created_at, updated_at
        ) VALUES (?, 'essays/hello', 'essays', 'zh', 'anonymous', 'Reader', 'Hi', '<p>Hi</p>', 'ip-x', 1, 'idem-1', ?, ?)`,
      ).run(commentId, now, now);

      // Duplicate idempotency_key rejected
      expect(() =>
        db
          .prepare(
            `INSERT INTO comments (
              id, content_slug, content_type, locale, author_type, author_name,
              body_markdown, body_sanitized_html, ip_hash, turnstile_verified,
              idempotency_key, created_at, updated_at
            ) VALUES (?, 'essays/hello', 'essays', 'zh', 'anonymous', 'Reader', 'Hi', '<p>Hi</p>', 'ip-x', 1, 'idem-1', ?, ?)`,
          )
          .run(uuidv7(), now, now),
      ).toThrow();

      // Invalid turnstile_verified (2) rejected
      expect(() =>
        db
          .prepare(
            `INSERT INTO comments (
              id, content_slug, content_type, locale, author_type, author_name,
              body_markdown, body_sanitized_html, ip_hash, turnstile_verified,
              idempotency_key, created_at, updated_at
            ) VALUES (?, 'essays/hello', 'essays', 'en', 'anonymous', 'Reader', 'Hi', '<p>Hi</p>', 'ip-x', 2, 'idem-bad-ts', ?, ?)`,
          )
          .run(uuidv7(), now, now),
      ).toThrow();

      // Invalid moderation_state rejected
      expect(() =>
        db
          .prepare(
            `INSERT INTO comments (
              id, content_slug, content_type, locale, author_type, author_name,
              body_markdown, body_sanitized_html, moderation_state, ip_hash,
              idempotency_key, created_at, updated_at
            ) VALUES (?, 'essays/hello', 'essays', 'en', 'anonymous', 'Reader', 'Hi', '<p>Hi</p>', 'unknown_state', 'ip-x', 'idem-bad-mod', ?, ?)`,
          )
          .run(uuidv7(), now, now),
      ).toThrow();

      // moderation_jobs.provider accepts all 4 allowed providers and rejects invalid ones
      const providers: ModerationProvider[] = [
        "cloud_llm",
        "openai_compatible",
        "workers_ai",
        "adk_http",
      ];
      for (const provider of providers) {
        db.prepare(
          "INSERT INTO moderation_jobs (id, comment_id, provider, provider_version, decision, latency_ms, created_at) VALUES (?, ?, ?, 'v1', 'NEED_HUMAN', 10, ?)",
        ).run(uuidv7(), commentId, provider, now);
      }
      expect(() =>
        db
          .prepare(
            "INSERT INTO moderation_jobs (id, comment_id, provider, provider_version, decision, latency_ms, created_at) VALUES (?, ?, 'local_ollama', 'v1', 'APPROVE', 10, ?)",
          )
          .run(uuidv7(), commentId, now),
      ).toThrow();

      // Unique github_discussion_cache.content_slug
      db.prepare(
        "INSERT INTO github_discussion_cache (id, content_slug, discussion_term, comments_json, fetched_at, expires_at, updated_at) VALUES (?, 'weekly/01', 'weekly/01', '[]', ?, ?, ?)",
      ).run(uuidv7(), now, now, now);
      expect(() =>
        db
          .prepare(
            "INSERT INTO github_discussion_cache (id, content_slug, discussion_term, comments_json, fetched_at, expires_at, updated_at) VALUES (?, 'weekly/01', 'weekly/01', '[]', ?, ?, ?)",
          )
          .run(uuidv7(), now, now, now),
      ).toThrow();

      // audit_logs actor_type CHECK
      db.prepare(
        "INSERT INTO audit_logs (id, actor_type, actor_ref, action, target_type, target_id, created_at) VALUES (?, 'ops_bot', 'bot-1', 'approve', 'comment', ?, ?)",
      ).run(uuidv7(), commentId, now);
      expect(() =>
        db
          .prepare(
            "INSERT INTO audit_logs (id, actor_type, actor_ref, action, target_type, target_id, created_at) VALUES (?, 'anonymous_admin', 'x', 'approve', 'comment', ?, ?)",
          )
          .run(uuidv7(), commentId, now),
      ).toThrow();

      // rate_limit_windows ANSI-SQL ON CONFLICT upsert + expired-window reset without INSERT OR REPLACE
      const upsertStmt = db.prepare(`
        INSERT INTO rate_limit_windows (id, bucket_key, window_start, hit_count, expires_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?)
        ON CONFLICT (bucket_key) DO UPDATE SET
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
        RETURNING hit_count, window_start, expires_at
      `);

      const r1 = upsertStmt.get(
        uuidv7(),
        "comment:10m:ip1:100",
        "2026-12-04T12:00:00.000Z",
        "2026-12-04T12:10:00.000Z",
        now,
      ) as { hit_count: number; window_start: string; expires_at: string };
      const r2 = upsertStmt.get(
        uuidv7(),
        "comment:10m:ip1:100",
        "2026-12-04T12:01:00.000Z",
        "2026-12-04T12:10:00.000Z",
        "2026-12-04T12:01:00.000Z",
      ) as { hit_count: number; window_start: string; expires_at: string };
      const r3Expired = upsertStmt.get(
        uuidv7(),
        "comment:10m:ip1:100",
        "2026-12-04T12:10:00.000Z",
        "2026-12-04T12:20:00.000Z",
        "2026-12-04T12:10:00.000Z",
      ) as { hit_count: number; window_start: string; expires_at: string };

      expect(r1).toEqual({
        hit_count: 1,
        window_start: "2026-12-04T12:00:00.000Z",
        expires_at: "2026-12-04T12:10:00.000Z",
      });
      expect(r2).toEqual({
        hit_count: 2,
        window_start: "2026-12-04T12:00:00.000Z",
        expires_at: "2026-12-04T12:10:00.000Z",
      });
      expect(r3Expired).toEqual({
        hit_count: 1,
        window_start: "2026-12-04T12:10:00.000Z",
        expires_at: "2026-12-04T12:20:00.000Z",
      });
    } finally {
      db.close();
    }
  });

  it("provides a type-safe BlogEnv contract and requireDatabase guard", () => {
    const minimalEnv: BlogEnv = {
      SITE_ORIGIN: "https://jsonlee12138.com",
      MODERATION_PROVIDER: "openai_compatible",
      DIGEST_CRON_ENABLED: "false",
    };
    expect(minimalEnv.DB).toBeUndefined();
    expect(minimalEnv.MODERATION_PROVIDER).toBe("openai_compatible");
    expect(() => requireDatabase(minimalEnv)).toThrow(
      "D1 binding `DB` is not configured in the Worker environment.",
    );

    const fakeDb = {} as D1Database;
    expect(requireDatabase({ DB: fakeDb })).toBe(fakeDb);
  });
});
