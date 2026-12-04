/**
 * D1 user and OAuth identity persistence.
 *
 * Security invariants:
 * - Identities are keyed strictly by `(provider, provider_user_id)`.
 * - NEVER auto-merge accounts across providers by email or `email_hash`:
 *   the same email via GitHub and Google MUST create independent `users` records.
 */

import type { OAuthProvider, OAuthUserProfile } from "../security/oauth";
import { sanitizeSafeUrl, stripControlChars } from "../security/sanitize";
import { uuidv7 } from "../uuid7";
import { type BlogEnv, requireDatabase } from "./env";

export interface UpsertedUserResult {
  userId: string;
  identityId: string;
  provider: OAuthProvider;
  displayName: string;
  avatarUrl: string | null;
  created: boolean;
}

export interface UpsertOAuthUserOptions {
  now?: () => Date;
  generateId?: () => string;
}

interface ExistingIdentityRow {
  id: string;
  user_id: string;
}

function normalizeDisplayName(raw: string, fallback: string): string {
  const cleaned = stripControlChars(raw, false).replace(/\s+/g, " ").trim().slice(0, 64);
  return cleaned || fallback;
}

export async function upsertOAuthUser(
  env: Pick<BlogEnv, "DB">,
  profile: OAuthUserProfile,
  options: UpsertOAuthUserOptions = {},
): Promise<UpsertedUserResult> {
  const db = requireDatabase(env);
  const nowIso = (options.now ?? (() => new Date()))().toISOString();
  const generateId = options.generateId ?? uuidv7;

  const fallbackName = profile.provider === "github" ? "GitHub Reader" : "Google Reader";
  const displayName = normalizeDisplayName(
    profile.displayName || profile.providerUsername || "",
    fallbackName,
  );
  const providerUsername = profile.providerUsername
    ? normalizeDisplayName(profile.providerUsername, "")
    : null;
  const avatarUrl = sanitizeSafeUrl(profile.avatarUrl);
  const emailHash = profile.emailHash ?? null;

  const existing = await db
    .prepare(
      `SELECT id, user_id
       FROM oauth_identities
       WHERE provider = ? AND provider_user_id = ?
       LIMIT 1`,
    )
    .bind(profile.provider, profile.providerUserId)
    .first<ExistingIdentityRow>();

  if (existing) {
    await db.batch([
      db
        .prepare(
          `UPDATE users
           SET display_name = ?,
               avatar_url = ?,
               email_hash = COALESCE(?, email_hash),
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(displayName, avatarUrl, emailHash, nowIso, existing.user_id),
      db
        .prepare(
          `UPDATE oauth_identities
           SET provider_username = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .bind(providerUsername || null, nowIso, existing.id),
    ]);

    return {
      userId: existing.user_id,
      identityId: existing.id,
      provider: profile.provider,
      displayName,
      avatarUrl,
      created: false,
    };
  }

  const candidateUserId = generateId();
  const candidateIdentityId = generateId();

  await db
    .prepare(
      `INSERT INTO users (
        id, display_name, avatar_url, email_hash, role, cursor_pref_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'reader', NULL, ?, ?)`,
    )
    .bind(candidateUserId, displayName, avatarUrl, emailHash, nowIso, nowIso)
    .run();

  const identityInsert = await db
    .prepare(
      `INSERT INTO oauth_identities (
        id, user_id, provider, provider_user_id, provider_username, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider, provider_user_id) DO NOTHING`,
    )
    .bind(
      candidateIdentityId,
      candidateUserId,
      profile.provider,
      profile.providerUserId,
      providerUsername || null,
      nowIso,
      nowIso,
    )
    .run();

  if ((identityInsert.meta?.changes ?? 0) > 0) {
    return {
      userId: candidateUserId,
      identityId: candidateIdentityId,
      provider: profile.provider,
      displayName,
      avatarUrl,
      created: true,
    };
  }

  // Concurrent callback race for the same (provider, provider_user_id):
  // clean up the unlinked candidate user and return the winning identity.
  await db.prepare(`DELETE FROM users WHERE id = ?`).bind(candidateUserId).run();

  const winner = await db
    .prepare(
      `SELECT id, user_id
       FROM oauth_identities
       WHERE provider = ? AND provider_user_id = ?
       LIMIT 1`,
    )
    .bind(profile.provider, profile.providerUserId)
    .first<ExistingIdentityRow>();

  if (!winner) {
    throw new Error("Failed to resolve OAuth identity after concurrent conflict.");
  }

  await db.batch([
    db
      .prepare(
        `UPDATE users
         SET display_name = ?,
             avatar_url = ?,
             email_hash = COALESCE(?, email_hash),
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(displayName, avatarUrl, emailHash, nowIso, winner.user_id),
    db
      .prepare(
        `UPDATE oauth_identities
         SET provider_username = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(providerUsername || null, nowIso, winner.id),
  ]);

  return {
    userId: winner.user_id,
    identityId: winner.id,
    provider: profile.provider,
    displayName,
    avatarUrl,
    created: false,
  };
}
