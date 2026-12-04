/**
 * Type-safe Cloudflare Worker environment bindings and variable contracts
 * shared across Phase 3 D1 persistence, auth, moderation, and GitHub modules.
 */

export type ModerationProvider = "openai_compatible" | "cloud_llm" | "workers_ai" | "adk_http";

export interface BlogEnv {
  // Cloudflare platform bindings (optional until provisioned per stage)
  ASSETS?: Fetcher;
  DB?: D1Database;
  AI?: Ai;
  CURSOR_ROOM?: DurableObjectNamespace;

  // Origin & site configuration
  SITE_URL?: string;
  SITE_ORIGIN?: string;

  // Moderation & scheduled digest configuration
  MODERATION_PROVIDER?: ModerationProvider;
  LLM_PROVIDER_MODE?: "workers_ai" | "openai_compatible";
  OPENAI_MODERATION_BASE_URL?: string;
  OPENAI_MODERATION_API_KEY?: string;
  OPENAI_MODERATION_MODEL?: string;
  OPENAI_COMPATIBLE_BASE_URL?: string;
  OPENAI_COMPATIBLE_API_KEY?: string;
  OPENAI_COMPATIBLE_MODEL?: string;
  ADK_MODERATION_ENDPOINT?: string;
  ADK_MODERATION_TOKEN?: string;
  DIGEST_CRON_ENABLED?: string;

  // Presence / Cursor Room
  IP_HASH_SECRET?: string;

  // Auth, Turnstile, GitHub Discussions, Resend & Ops API
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  OWNER_EMAIL?: string;
  EMAIL_ACTION_SECRET?: string;
  OPS_MODERATION_API_KEY?: string;
}

/**
 * Retrieve the required Cloudflare D1 binding or throw an explicit configuration error.
 */
export function requireDatabase(env: Pick<BlogEnv, "DB">): D1Database {
  if (!env.DB) {
    throw new Error("D1 binding `DB` is not configured in the Worker environment.");
  }
  return env.DB;
}
