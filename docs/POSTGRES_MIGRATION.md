# Cloudflare D1 (SQLite) → PostgreSQL Migration Guide

This document defines the canonical type mappings, 9-table PostgreSQL DDL equivalents, and zero-downtime migration procedure for `jsonlee12138.com` (`migrations/0001_initial_schema.sql`).

Because the D1 schema enforces **RFC 9562 UUID v7** primary keys and strict **ANSI-SQL** compatibility (zero `AUTOINCREMENT`, `ROWID`, `GLOB`, `MATCH`, or `INSERT OR REPLACE`), migrating to PostgreSQL requires **zero primary-key renumbering** and **zero relational model rewrites**.

---

## 1. Data Type Mapping (D1 SQLite → PostgreSQL)

| Logical Field Category | D1 / SQLite Definition | PostgreSQL Definition | Conversion / Casting Notes |
| --- | --- | --- | --- |
| Primary & foreign keys (`id`, `*_id`, `claim_id`) | `TEXT` (36-char lowercase RFC 9562 UUID v7) | `UUID` | Direct lossless cast via `col::uuid`; B-Tree append locality preserved |
| Timestamps (`*_at`, `window_start`) | `TEXT` (`YYYY-MM-DDTHH:MM:SS.sssZ`) | `TIMESTAMPTZ` | Direct lossless cast via `col::timestamptz` (already UTC ISO-8601) |
| Booleans (`turnstile_verified`) | `INTEGER NOT NULL DEFAULT 0 CHECK (col IN (0, 1))` | `BOOLEAN NOT NULL DEFAULT FALSE` | Convert `(turnstile_verified = 1)` during backfill |
| JSON payloads (`*_json`) | `TEXT` | `JSONB` | Direct lossless cast via `col::jsonb` |
| Confidence score (`confidence`) | `REAL` | `DOUBLE PRECISION` | 64-bit IEEE-754 floating point parity |
| Integer counters / numbers (`latency_ms`, `hit_count`, `discussion_number`) | `INTEGER` | `INTEGER` | Identical 32/64-bit signed integer semantics (`BIGINT` optional if needed) |
| Strings & enum columns | `TEXT` + `CHECK (col IN (...))` | `TEXT` + `CHECK (col IN (...))` | Keep identical `CHECK` constraints for portability |

---

## 2. 9-Table DDL Conversion Reference

Below is the exact PostgreSQL DDL target corresponding to [`migrations/0001_initial_schema.sql`](../migrations/0001_initial_schema.sql).

```sql
-- 1. users
CREATE TABLE users (
  id UUID PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  email_hash TEXT,
  role TEXT NOT NULL DEFAULT 'reader' CHECK (role IN ('reader', 'owner')),
  cursor_pref_json JSONB,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- 2. oauth_identities
CREATE TABLE oauth_identities (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_user_id TEXT NOT NULL,
  provider_username TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_oauth_provider_uid UNIQUE (provider, provider_user_id)
);
CREATE INDEX idx_oauth_user_id ON oauth_identities (user_id);

-- 3. user_sessions
CREATE TABLE user_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_user_sessions_token_hash UNIQUE (token_hash)
);
CREATE INDEX idx_user_sessions_user_active ON user_sessions (user_id, expires_at);

-- 4. comments
CREATE TABLE comments (
  id UUID PRIMARY KEY,
  content_slug TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('weekly', 'essays', 'products')),
  locale TEXT NOT NULL CHECK (locale IN ('en', 'zh')),
  parent_id UUID REFERENCES comments(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_type TEXT NOT NULL CHECK (author_type IN ('anonymous', 'github', 'google')),
  author_name TEXT NOT NULL,
  author_email_hash TEXT,
  body_markdown TEXT NOT NULL,
  body_sanitized_html TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'deleted')),
  moderation_state TEXT NOT NULL DEFAULT 'queued' CHECK (moderation_state IN (
    'queued',
    'ai_approved',
    'ai_rejected',
    'need_human',
    'degraded_pending',
    'human_approved',
    'human_rejected',
    'human_deleted'
  )),
  ip_hash TEXT NOT NULL,
  turnstile_verified BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  deleted_at TIMESTAMPTZ,
  CONSTRAINT uq_comments_idempotency_key UNIQUE (idempotency_key)
);
CREATE INDEX idx_comments_slug_status_created ON comments (content_slug, status, created_at);
CREATE INDEX idx_comments_moderation_queue ON comments (status, moderation_state, created_at);
CREATE INDEX idx_comments_parent_id ON comments (parent_id);

-- 5. moderation_jobs
CREATE TABLE moderation_jobs (
  id UUID PRIMARY KEY,
  comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('cloud_llm', 'openai_compatible', 'workers_ai', 'adk_http')),
  provider_version TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVE', 'NEED_HUMAN', 'REJECT', 'ERROR')),
  confidence DOUBLE PRECISION,
  categories_json JSONB,
  reason TEXT,
  latency_ms INTEGER NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_mod_jobs_comment_created ON moderation_jobs (comment_id, created_at);

-- 6. moderation_action_tokens
CREATE TABLE moderation_action_tokens (
  id UUID PRIMARY KEY,
  comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approve', 'reject', 'delete')),
  token_hash TEXT NOT NULL,
  claim_id UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_mod_tokens_hash UNIQUE (token_hash)
);
CREATE INDEX idx_mod_tokens_comment_action ON moderation_action_tokens (comment_id, action);
CREATE INDEX idx_mod_tokens_claim ON moderation_action_tokens (id, claim_id);
CREATE INDEX idx_mod_tokens_expires ON moderation_action_tokens (expires_at);

-- 7. github_discussion_cache
CREATE TABLE github_discussion_cache (
  id UUID PRIMARY KEY,
  content_slug TEXT NOT NULL,
  discussion_term TEXT NOT NULL,
  discussion_number INTEGER,
  discussion_url TEXT,
  comments_json JSONB NOT NULL,
  etag TEXT,
  fetched_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_gh_cache_slug UNIQUE (content_slug)
);
CREATE INDEX idx_gh_cache_expires ON github_discussion_cache (expires_at);

-- 8. audit_logs
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'ai_moderator', 'owner_email', 'ops_bot')),
  actor_ref TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_audit_target ON audit_logs (target_type, target_id, created_at);

-- 9. rate_limit_windows
CREATE TABLE rate_limit_windows (
  id UUID PRIMARY KEY,
  bucket_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_rate_limit_bucket UNIQUE (bucket_key)
);
CREATE INDEX idx_rate_limit_expires ON rate_limit_windows (expires_at);
```

### Per-Table Migration Notes

1. **`users`**: `cursor_pref_json` transforms from `TEXT` to `JSONB`; validate JSON before import (`SELECT id FROM users WHERE cursor_pref_json IS NOT NULL AND NOT json_valid(cursor_pref_json)`).
2. **`oauth_identities`**: Preserve `uq_oauth_provider_uid UNIQUE (provider, provider_user_id)`; never merge accounts across providers by unverified email.
3. **`user_sessions`**: Expired/revoked rows (`expires_at < now OR revoked_at IS NOT NULL`) may be pruned prior to backfill to shrink transfer volume.
4. **`comments`**: Self-referential `parent_id` requires parent rows to be inserted before child rows (or `SET CONSTRAINTS` / `ORDER BY parent_id NULLS FIRST, id ASC`, since UUID v7 IDs are already chronologically ordered). Convert `turnstile_verified` (`0`/`1`) to `BOOLEAN`.
5. **`moderation_jobs`**: Preserves the 4-provider constraint (`'cloud_llm'`, `'openai_compatible'`, `'workers_ai'`, `'adk_http'`), `confidence` maps to `DOUBLE PRECISION`, and `categories_json` maps to `JSONB`.
6. **`moderation_action_tokens`**: `claim_id` maps to nullable `UUID`; retain `idx_mod_tokens_claim (id, claim_id)` to support atomic single-batch claim gating. In PostgreSQL, replace D1 `env.DB.batch([...])` with a single `BEGIN; ... COMMIT;` transaction using `UPDATE ... RETURNING` or CTEs.
7. **`github_discussion_cache`**: Ephemeral SWR cache; `comments_json` maps to `JSONB`, or rows can simply be re-warmed on demand.
8. **`audit_logs`**: Note `target_id` stays `TEXT` (not `UUID`) so audit logs can reference non-UUID targets if future entities require it, while UUID targets remain valid text strings.
9. **`rate_limit_windows`**: `ON CONFLICT (bucket_key) DO UPDATE` works identically in both SQLite and PostgreSQL; keep `expires_at <= excluded.window_start` reset logic intact.

---

## 3. Zero-Downtime Migration Playbook

### Phase A — Provision PostgreSQL & Apply Target DDL
1. Provision managed PostgreSQL (e.g., Neon, Supabase, or RDS via Cloudflare Hyperdrive).
2. Apply the 9-table PostgreSQL DDL above and verify all constraints, `CHECK` rules, and indexes exist.
3. Confirm application queries pass `src/lib/db/portability.ts` (`auditSqlPortability` / `auditTypeScriptDbPortability`) with zero violations.

### Phase B — Enable Dual-Write (D1 Primary, PG Shadow)
1. Deploy a Worker repository adapter behind an environment flag (`DB_BACKEND=d1_dual_write`) that writes to D1 first and mirrors writes asynchronously (or via idempotent `ON CONFLICT (id) DO UPDATE`) to PostgreSQL via Hyperdrive.
2. Ensure all write paths pass explicit UUID v7 `id` and UTC ISO-8601 timestamps from the Worker rather than database-side defaults.

### Phase C — Historical Backfill
1. Export D1 snapshot (`wrangler d1 export jsonlee-blog-db --remote --output=d1-dump.sql` or paginated read).
2. Load tables in topological foreign-key order:
   1. `users`
   2. `oauth_identities`, `user_sessions`
   3. `comments` (root comments `parent_id IS NULL` first, then replies `parent_id IS NOT NULL`, sorted by `id ASC`)
   4. `moderation_jobs`, `moderation_action_tokens`
   5. `github_discussion_cache`, `audit_logs`, `rate_limit_windows`
3. Use `ON CONFLICT (id) DO NOTHING` (or `DO UPDATE` on mutable tables) so backfill is safely idempotent with concurrent dual-writes.

### Phase D — Parity & Integrity Verification
1. Compare per-table row counts between D1 and PostgreSQL across all 9 tables.
2. Spot-check newest and oldest UUID v7 records (`MIN(id)`, `MAX(id)`), `comments.status` / `moderation_state` distributions, and `moderation_action_tokens` unclaimed/claimed counts.
3. Verify read shadow queries return identical normalized DTOs on `/api/comments`, `/api/auth/me`, and `/api/ops/moderation/*`.

### Phase E — Cutover & Rollback Readiness
1. Flip reads to PostgreSQL (`DB_BACKEND=pg_primary_dual_write`), keeping D1 updated during a 24–72 hour soak window for instant rollback.
2. Once stable, disable D1 shadow writes (`DB_BACKEND=pg_only`) and archive the final D1 export snapshot before removing the D1 binding from `wrangler.jsonc`.
