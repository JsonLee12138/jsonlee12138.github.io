-- Dialect: ANSI-SQL compatible (Cloudflare D1 / SQLite -> PostgreSQL zero-rewrite target)
-- Primary keys across all tables use application-generated RFC 9562 UUID v7 strings.
-- Timestamps use UTC ISO-8601 millisecond strings (YYYY-MM-DDTHH:MM:SS.sssZ).

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  email_hash TEXT,
  role TEXT NOT NULL DEFAULT 'reader' CHECK (role IN ('reader', 'owner')),
  cursor_pref_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE oauth_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_user_id TEXT NOT NULL,
  provider_username TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_oauth_provider_uid UNIQUE (provider, provider_user_id)
);
CREATE INDEX idx_oauth_user_id ON oauth_identities (user_id);

CREATE TABLE user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  CONSTRAINT uq_user_sessions_token_hash UNIQUE (token_hash)
);
CREATE INDEX idx_user_sessions_user_active ON user_sessions (user_id, expires_at);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  content_slug TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('weekly', 'essays', 'products')),
  locale TEXT NOT NULL CHECK (locale IN ('en', 'zh')),
  parent_id TEXT REFERENCES comments(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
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
  turnstile_verified INTEGER NOT NULL DEFAULT 0 CHECK (turnstile_verified IN (0, 1)),
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CONSTRAINT uq_comments_idempotency_key UNIQUE (idempotency_key)
);
CREATE INDEX idx_comments_slug_status_created ON comments (content_slug, status, created_at);
CREATE INDEX idx_comments_moderation_queue ON comments (status, moderation_state, created_at);
CREATE INDEX idx_comments_parent_id ON comments (parent_id);

CREATE TABLE moderation_jobs (
  id TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('cloud_llm', 'openai_compatible', 'workers_ai', 'adk_http')),
  provider_version TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVE', 'NEED_HUMAN', 'REJECT', 'ERROR')),
  confidence REAL,
  categories_json TEXT,
  reason TEXT,
  latency_ms INTEGER NOT NULL,
  error_message TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_mod_jobs_comment_created ON moderation_jobs (comment_id, created_at);

CREATE TABLE moderation_action_tokens (
  id TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approve', 'reject', 'delete')),
  token_hash TEXT NOT NULL,
  claim_id TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  CONSTRAINT uq_mod_tokens_hash UNIQUE (token_hash)
);
CREATE INDEX idx_mod_tokens_comment_action ON moderation_action_tokens (comment_id, action);
CREATE INDEX idx_mod_tokens_claim ON moderation_action_tokens (id, claim_id);
CREATE INDEX idx_mod_tokens_expires ON moderation_action_tokens (expires_at);

CREATE TABLE github_discussion_cache (
  id TEXT PRIMARY KEY,
  content_slug TEXT NOT NULL,
  discussion_term TEXT NOT NULL,
  discussion_number INTEGER,
  discussion_url TEXT,
  comments_json TEXT NOT NULL,
  etag TEXT,
  fetched_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_gh_cache_slug UNIQUE (content_slug)
);
CREATE INDEX idx_gh_cache_expires ON github_discussion_cache (expires_at);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'ai_moderator', 'owner_email', 'ops_bot')),
  actor_ref TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_target ON audit_logs (target_type, target_id, created_at);

CREATE TABLE rate_limit_windows (
  id TEXT PRIMARY KEY,
  bucket_key TEXT NOT NULL,
  window_start TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_rate_limit_bucket UNIQUE (bucket_key)
);
CREATE INDEX idx_rate_limit_expires ON rate_limit_windows (expires_at);
