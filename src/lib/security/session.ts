/**
 * D1-backed 30-day session lifecycle (`blog_session`) and Presence auth resolver.
 *
 * Security invariants:
 * - Raw session tokens exist only in `HttpOnly; SameSite=Lax; Path=/` cookies;
 *   D1 `user_sessions` persists only SHA-256 hex digests (`token_hash`).
 * - Session lookup enforces `revoked_at IS NULL AND expires_at > now` both in SQL
 *   and in JS clock verification.
 * - `resolvePresenceAuthUser` conforms to `PresenceAuthResolver` from `upgrade.ts`
 *   so `/api/presence/ws` injects trusted `X-Presence-Auth-User` headers.
 */

import type { BlogEnv } from "../db/env";
import { sanitizeName, type PresenceAuthUser } from "../presence/protocol";
import type { PresenceUpgradeEnv } from "../presence/upgrade";
import { uuidv7 } from "../uuid7";
import { generateRandomNonce, sha256Hex } from "./hmac";
import { sanitizeSafeUrl } from "./sanitize";

export const SESSION_COOKIE_NAME = "blog_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export type SessionProvider = "github" | "google";

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  emailHash: string | null;
  provider: SessionProvider | null;
  role: "reader" | "owner";
  expiresAt: string;
}

export interface SessionLifecycleOptions {
  now?: () => Date;
  generateId?: () => string;
  generateToken?: () => string;
}

interface SessionLookupRow {
  session_id: string;
  user_id: string;
  expires_at: string;
  revoked_at: string | null;
  display_name: string;
  avatar_url: string | null;
  email_hash: string | null;
  role: string;
  provider: string | null;
}

function isLocalhostHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export function shouldUseSecureCookie(
  request: Request,
  env?: Pick<BlogEnv, "SITE_ORIGIN">,
): boolean {
  try {
    const reqUrl = new URL(request.url);
    if (reqUrl.protocol === "http:" && isLocalhostHost(reqUrl.hostname)) {
      return false;
    }
    if (reqUrl.protocol === "http:" && env?.SITE_ORIGIN) {
      const configured = new URL(env.SITE_ORIGIN);
      if (isLocalhostHost(configured.hostname) && configured.protocol === "http:") {
        return false;
      }
    }
    return true;
  } catch {
    return true;
  }
}

export function parseCookieHeader(cookieHeader: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!cookieHeader) {
    return cookies;
  }
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!name || cookies.has(name)) {
      continue;
    }
    try {
      cookies.set(name, decodeURIComponent(rawValue));
    } catch {
      cookies.set(name, rawValue);
    }
  }
  return cookies;
}

export function serializeCookie(
  name: string,
  value: string,
  options: {
    maxAgeSeconds: number;
    secure: boolean;
    httpOnly?: boolean;
    sameSite?: "Lax" | "Strict" | "None";
    path?: string;
    expiresAt?: Date;
  },
): string {
  const segments = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path ?? "/"}`,
    `Max-Age=${Math.max(0, Math.trunc(options.maxAgeSeconds))}`,
    `SameSite=${options.sameSite ?? "Lax"}`,
  ];
  if (options.expiresAt) {
    segments.push(`Expires=${options.expiresAt.toUTCString()}`);
  }
  if (options.httpOnly ?? true) {
    segments.push("HttpOnly");
  }
  if (options.secure) {
    segments.push("Secure");
  }
  return segments.join("; ");
}

export function serializeSessionCookie(
  rawToken: string,
  options: { secure: boolean; maxAgeSeconds?: number },
): string {
  return serializeCookie(SESSION_COOKIE_NAME, rawToken, {
    maxAgeSeconds: options.maxAgeSeconds ?? SESSION_TTL_SECONDS,
    secure: options.secure,
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
  });
}

export function clearSessionCookie(options: { secure: boolean }): string {
  return serializeCookie(SESSION_COOKIE_NAME, "", {
    maxAgeSeconds: 0,
    expiresAt: new Date(0),
    secure: options.secure,
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
  });
}

export async function createUserSession(
  env: Pick<BlogEnv, "DB">,
  userId: string,
  options: SessionLifecycleOptions = {},
): Promise<{ sessionId: string; rawToken: string; expiresAt: string }> {
  if (!env.DB) {
    throw new Error("D1 binding `DB` is required to create a user session.");
  }
  const now = (options.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const sessionId = (options.generateId ?? uuidv7)();
  const rawToken = (options.generateToken ?? (() => generateRandomNonce(32)))();
  const tokenHash = await sha256Hex(rawToken);

  await env.DB.prepare(
    `INSERT INTO user_sessions (
      id, user_id, token_hash, expires_at, revoked_at, created_at
    ) VALUES (?, ?, ?, ?, NULL, ?)`,
  )
    .bind(sessionId, userId, tokenHash, expiresAt, nowIso)
    .run();

  return { sessionId, rawToken, expiresAt };
}

function isValidSessionToken(token: string | undefined): token is string {
  if (!token) {
    return false;
  }
  return token.length >= 24 && token.length <= 256 && /^[A-Za-z0-9_-]+$/.test(token);
}

export async function resolveSessionFromRequest(
  request: Request,
  env: Pick<BlogEnv, "DB">,
  options: Pick<SessionLifecycleOptions, "now"> = {},
): Promise<AuthenticatedSession | null> {
  if (!env.DB) {
    return null;
  }

  const cookies = parseCookieHeader(request.headers.get("Cookie"));
  const rawToken = cookies.get(SESSION_COOKIE_NAME);
  if (!isValidSessionToken(rawToken)) {
    return null;
  }

  const now = (options.now ?? (() => new Date()))();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const tokenHash = await sha256Hex(rawToken);

  const row = await env.DB.prepare(
    `SELECT
       s.id AS session_id,
       s.user_id AS user_id,
       s.expires_at AS expires_at,
       s.revoked_at AS revoked_at,
       u.display_name AS display_name,
       u.avatar_url AS avatar_url,
       u.email_hash AS email_hash,
       u.role AS role,
       oi.provider AS provider
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     LEFT JOIN oauth_identities oi ON oi.user_id = u.id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > ?
     ORDER BY oi.created_at ASC
     LIMIT 1`,
  )
    .bind(tokenHash, nowIso)
    .first<SessionLookupRow>();

  if (!row || row.revoked_at !== null) {
    return null;
  }

  const expiresMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return null;
  }

  const provider = row.provider === "github" || row.provider === "google" ? row.provider : null;

  return {
    sessionId: row.session_id,
    userId: row.user_id,
    displayName: row.display_name,
    avatarUrl: sanitizeSafeUrl(row.avatar_url),
    emailHash: row.email_hash ?? null,
    provider,
    role: row.role === "owner" ? "owner" : "reader",
    expiresAt: row.expires_at,
  };
}

export async function revokeUserSession(
  request: Request,
  env: Pick<BlogEnv, "DB">,
  options: Pick<SessionLifecycleOptions, "now"> = {},
): Promise<boolean> {
  if (!env.DB) {
    return false;
  }

  const cookies = parseCookieHeader(request.headers.get("Cookie"));
  const rawToken = cookies.get(SESSION_COOKIE_NAME);
  if (!isValidSessionToken(rawToken)) {
    return false;
  }

  const nowIso = (options.now ?? (() => new Date()))().toISOString();
  const tokenHash = await sha256Hex(rawToken);

  const res = await env.DB.prepare(
    `UPDATE user_sessions
     SET revoked_at = ?
     WHERE token_hash = ?
       AND revoked_at IS NULL`,
  )
    .bind(nowIso, tokenHash)
    .run();

  return (res.meta?.changes ?? 0) > 0;
}

/**
 * Resolve trusted authenticated user identity from `blog_session` for WebSocket
 * presence upgrade (`X-Presence-Auth-User`).
 */
export async function resolvePresenceAuthUser(
  request: Request,
  env: PresenceUpgradeEnv,
): Promise<PresenceAuthUser | null> {
  const session = await resolveSessionFromRequest(request, env);
  if (!session) {
    return null;
  }
  const displayName = sanitizeName(session.displayName) ?? "Member";
  return {
    userId: session.userId,
    displayName,
  };
}
