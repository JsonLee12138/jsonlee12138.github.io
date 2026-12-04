/**
 * GitHub & Google OAuth 2.0 + PKCE (`S256`) transaction signing, callback validation,
 * Open Redirect defense, and bounded-timeout token/profile exchange.
 *
 * Explicitly restricted to `github` and `google` providers only.
 */

import type { BlogEnv } from "../db/env";
import {
  constantTimeSha256Equal,
  fromBase64Url,
  generateRandomNonce,
  sha256Bytes,
  sha256Hex,
  signHmacSha256Base64Url,
  toBase64Url,
  verifyHmacSha256Base64Url,
} from "./hmac";
import { sanitizeSafeUrl, stripControlChars } from "./sanitize";
import { parseCookieHeader, serializeCookie, shouldUseSecureCookie } from "./session";

export const OAUTH_PROVIDERS = ["github", "google"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const OAUTH_TX_COOKIE_NAME = "blog_oauth_tx";
export const OAUTH_TX_TTL_SECONDS = 600;
export const OAUTH_TX_TTL_MS = OAUTH_TX_TTL_SECONDS * 1000;
export const OAUTH_HTTP_TIMEOUT_MS = 8000;

const DEFAULT_SITE_ORIGIN = "https://jsonlee12138.com";
const RETURN_TO_DUMMY_ORIGIN = "https://return-to.invalid";

export interface OAuthTxPayload {
  v: 1;
  provider: OAuthProvider;
  state: string;
  codeVerifier: string;
  returnTo: string;
  exp: number;
}

export interface OAuthUserProfile {
  provider: OAuthProvider;
  providerUserId: string;
  providerUsername: string | null;
  displayName: string;
  avatarUrl: string | null;
  emailHash: string | null;
}

export interface OAuthStartResult {
  ok: true;
  authorizeUrl: string;
  setCookieHeader: string;
  state: string;
  returnTo: string;
}

export interface OAuthErrorResult {
  ok: false;
  status: 400 | 403 | 502 | 503;
  code:
    | "unsupported_provider"
    | "oauth_not_configured"
    | "missing_tx"
    | "invalid_tx"
    | "expired_tx"
    | "state_mismatch"
    | "provider_error"
    | "missing_code"
    | "token_exchange_failed"
    | "profile_fetch_failed";
  message: string;
}

export interface OAuthOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
  generateNonce?: () => string;
}

interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function isLocalhostHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return value === "github" || value === "google";
}

function normalizeSiteOrigin(rawOrigin?: string): string {
  const candidate = (rawOrigin || DEFAULT_SITE_ORIGIN).trim();
  try {
    return new URL(candidate).origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

export function resolveOAuthRedirectUri(
  provider: OAuthProvider,
  request: Request,
  env: Pick<BlogEnv, "SITE_ORIGIN">,
): string {
  try {
    const reqUrl = new URL(request.url);
    if (
      isLocalhostHost(reqUrl.hostname) &&
      (reqUrl.protocol === "http:" || reqUrl.protocol === "https:")
    ) {
      return `${reqUrl.origin}/api/auth/callback/${provider}`;
    }
  } catch {
    // Fall through to SITE_ORIGIN.
  }
  return `${normalizeSiteOrigin(env.SITE_ORIGIN)}/api/auth/callback/${provider}`;
}

/**
 * Strictly validate an internal relative `returnTo` path to prevent Open Redirects.
 * Rejects protocol-relative (`//`), backslashes (`\`), control characters,
 * encoded slash tricks, and any cross-origin / scheme URLs.
 */
export function sanitizeReturnTo(raw: string | null | undefined, fallback = "/"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1024) {
    return fallback;
  }

  if (raw !== raw.trim()) {
    return fallback;
  }

  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return fallback;
    }
  }

  if (raw.includes("\\")) {
    return fallback;
  }

  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return fallback;
  }

  if (/^\/+(?:%2f|%5c)/i.test(raw)) {
    return fallback;
  }

  try {
    const parsed = new URL(raw, RETURN_TO_DUMMY_ORIGIN);
    if (parsed.origin !== RETURN_TO_DUMMY_ORIGIN) {
      return fallback;
    }
    if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

function resolveProviderCredentials(
  provider: OAuthProvider,
  env: BlogEnv,
): ProviderCredentials | null {
  if (provider === "github") {
    const clientId = env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = env.GITHUB_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return null;
    }
    return { clientId, clientSecret };
  }

  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
}

function resolveTxSigningSecret(env: BlogEnv, providerSecret: string): string {
  return (
    env.OAUTH_STATE_SECRET?.trim() ||
    env.EMAIL_ACTION_SECRET?.trim() ||
    env.IP_HASH_SECRET?.trim() ||
    providerSecret
  );
}

export async function createPkceChallenge(codeVerifier: string): Promise<string> {
  const digest = await sha256Bytes(codeVerifier);
  return toBase64Url(digest);
}

export function clearOAuthTxCookie(request: Request, env: Pick<BlogEnv, "SITE_ORIGIN">): string {
  return serializeCookie(OAUTH_TX_COOKIE_NAME, "", {
    maxAgeSeconds: 0,
    expiresAt: new Date(0),
    secure: shouldUseSecureCookie(request, env),
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
  });
}

export async function startOAuthTransaction(input: {
  provider: OAuthProvider;
  request: Request;
  env: BlogEnv;
  returnTo?: string | null;
  options?: OAuthOptions;
}): Promise<OAuthStartResult | OAuthErrorResult> {
  const creds = resolveProviderCredentials(input.provider, input.env);
  if (!creds) {
    return {
      ok: false,
      status: 503,
      code: "oauth_not_configured",
      message: `${input.provider} OAuth is not configured.`,
    };
  }

  const nowMs = (input.options?.now ?? (() => new Date()))().getTime();
  const nonceFactory = input.options?.generateNonce ?? (() => generateRandomNonce(32));
  const state = nonceFactory();
  const codeVerifier = nonceFactory();
  const codeChallenge = await createPkceChallenge(codeVerifier);
  const safeReturnTo = sanitizeReturnTo(input.returnTo, "/");
  const redirectUri = resolveOAuthRedirectUri(input.provider, input.request, input.env);

  const txPayload: OAuthTxPayload = {
    v: 1,
    provider: input.provider,
    state,
    codeVerifier,
    returnTo: safeReturnTo,
    exp: nowMs + OAUTH_TX_TTL_MS,
  };

  const payloadB64 = toBase64Url(textEncoder.encode(JSON.stringify(txPayload)));
  const secret = resolveTxSigningSecret(input.env, creds.clientSecret);
  const sig = await signHmacSha256Base64Url(secret, `oauth-tx:${payloadB64}`);
  const cookieValue = `${payloadB64}.${sig}`;

  const setCookieHeader = serializeCookie(OAUTH_TX_COOKIE_NAME, cookieValue, {
    maxAgeSeconds: OAUTH_TX_TTL_SECONDS,
    secure: shouldUseSecureCookie(input.request, input.env),
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
  });

  const authorizeUrl = new URL(
    input.provider === "github"
      ? "https://github.com/login/oauth/authorize"
      : "https://accounts.google.com/o/oauth2/v2/auth",
  );
  authorizeUrl.searchParams.set("client_id", creds.clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("code_challenge", codeChallenge);
  authorizeUrl.searchParams.set("code_challenge_method", "S256");

  if (input.provider === "github") {
    authorizeUrl.searchParams.set("scope", "read:user");
  } else {
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("scope", "openid profile email");
  }

  return {
    ok: true,
    authorizeUrl: authorizeUrl.toString(),
    setCookieHeader,
    state,
    returnTo: safeReturnTo,
  };
}

export async function createOAuthStartResponse(
  provider: OAuthProvider,
  request: Request,
  env: BlogEnv,
  options?: OAuthOptions,
): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = url.searchParams.get("returnTo");
  const started = await startOAuthTransaction({
    provider,
    request,
    env,
    returnTo,
    options,
  });

  if (!started.ok) {
    return new Response(JSON.stringify({ ok: false, code: started.code, error: started.message }), {
      status: started.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: started.authorizeUrl,
      "Set-Cookie": started.setCookieHeader,
      "Cache-Control": "no-store",
    },
  });
}

export async function verifyOAuthCallbackTx(input: {
  provider: OAuthProvider;
  request: Request;
  env: BlogEnv;
  state: string | null;
  now?: () => Date;
}): Promise<{ ok: true; tx: OAuthTxPayload } | OAuthErrorResult> {
  const creds = resolveProviderCredentials(input.provider, input.env);
  if (!creds) {
    return {
      ok: false,
      status: 503,
      code: "oauth_not_configured",
      message: `${input.provider} OAuth is not configured.`,
    };
  }

  const cookies = parseCookieHeader(input.request.headers.get("Cookie"));
  const rawTxCookie = cookies.get(OAUTH_TX_COOKIE_NAME);
  if (!rawTxCookie) {
    return {
      ok: false,
      status: 403,
      code: "missing_tx",
      message: "Missing OAuth transaction cookie.",
    };
  }

  const dotIdx = rawTxCookie.indexOf(".");
  if (dotIdx <= 0 || dotIdx === rawTxCookie.length - 1) {
    return {
      ok: false,
      status: 403,
      code: "invalid_tx",
      message: "Malformed OAuth transaction cookie.",
    };
  }

  const payloadB64 = rawTxCookie.slice(0, dotIdx);
  const sig = rawTxCookie.slice(dotIdx + 1);
  const secret = resolveTxSigningSecret(input.env, creds.clientSecret);
  const validSig = await verifyHmacSha256Base64Url(secret, `oauth-tx:${payloadB64}`, sig);
  if (!validSig) {
    return {
      ok: false,
      status: 403,
      code: "invalid_tx",
      message: "Invalid OAuth transaction signature.",
    };
  }

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) {
    return {
      ok: false,
      status: 403,
      code: "invalid_tx",
      message: "Corrupted OAuth transaction payload.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(payloadBytes));
  } catch {
    return {
      ok: false,
      status: 403,
      code: "invalid_tx",
      message: "Unreadable OAuth transaction payload.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      status: 403,
      code: "invalid_tx",
      message: "Invalid OAuth transaction structure.",
    };
  }

  const candidate = parsed as Partial<OAuthTxPayload>;
  if (
    candidate.v !== 1 ||
    candidate.provider !== input.provider ||
    typeof candidate.state !== "string" ||
    !candidate.state ||
    typeof candidate.codeVerifier !== "string" ||
    !candidate.codeVerifier ||
    typeof candidate.exp !== "number" ||
    !Number.isFinite(candidate.exp)
  ) {
    return {
      ok: false,
      status: 403,
      code: "invalid_tx",
      message: "Invalid OAuth transaction fields.",
    };
  }

  const nowMs = (input.now ?? (() => new Date()))().getTime();
  if (nowMs > candidate.exp) {
    return {
      ok: false,
      status: 403,
      code: "expired_tx",
      message: "OAuth transaction expired.",
    };
  }

  if (!input.state) {
    return {
      ok: false,
      status: 403,
      code: "state_mismatch",
      message: "Missing OAuth state parameter.",
    };
  }

  const stateMatched = await constantTimeSha256Equal(input.state, candidate.state);
  if (!stateMatched) {
    return {
      ok: false,
      status: 403,
      code: "state_mismatch",
      message: "OAuth state mismatch.",
    };
  }

  return {
    ok: true,
    tx: {
      v: 1,
      provider: candidate.provider,
      state: candidate.state,
      codeVerifier: candidate.codeVerifier,
      returnTo: sanitizeReturnTo(candidate.returnTo, "/"),
      exp: candidate.exp,
    },
  };
}

function cleanDisplayName(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") {
    return fallback;
  }
  const cleaned = stripControlChars(raw, false).replace(/\s+/g, " ").trim().slice(0, 64);
  return cleaned || fallback;
}

export async function exchangeOAuthCodeAndFetchProfile(
  input: {
    provider: OAuthProvider;
    code: string;
    codeVerifier: string;
    redirectUri: string;
    env: BlogEnv;
  },
  options: OAuthOptions = {},
): Promise<{ ok: true; profile: OAuthUserProfile } | OAuthErrorResult> {
  const creds = resolveProviderCredentials(input.provider, input.env);
  if (!creds) {
    return {
      ok: false,
      status: 503,
      code: "oauth_not_configured",
      message: `${input.provider} OAuth is not configured.`,
    };
  }

  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs =
    options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : OAUTH_HTTP_TIMEOUT_MS;

  if (input.provider === "github") {
    const tokenBody = new URLSearchParams();
    tokenBody.set("client_id", creds.clientId);
    tokenBody.set("client_secret", creds.clientSecret);
    tokenBody.set("code", input.code);
    tokenBody.set("redirect_uri", input.redirectUri);
    tokenBody.set("code_verifier", input.codeVerifier);

    let accessToken = "";
    try {
      const tokenRes = await fetchImpl("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: tokenBody.toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!tokenRes.ok) {
        return {
          ok: false,
          status: 502,
          code: "token_exchange_failed",
          message: "GitHub token exchange failed.",
        };
      }
      const tokenJson = (await tokenRes.json()) as { access_token?: unknown };
      if (typeof tokenJson.access_token !== "string" || !tokenJson.access_token.trim()) {
        return {
          ok: false,
          status: 502,
          code: "token_exchange_failed",
          message: "GitHub access token missing.",
        };
      }
      accessToken = tokenJson.access_token.trim();
    } catch {
      return {
        ok: false,
        status: 502,
        code: "token_exchange_failed",
        message: "GitHub token exchange timed out or failed.",
      };
    }

    try {
      const userRes = await fetchImpl("https://api.github.com/user", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "jsonlee12138-blog",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!userRes.ok) {
        return {
          ok: false,
          status: 502,
          code: "profile_fetch_failed",
          message: "GitHub profile fetch failed.",
        };
      }
      const userJson = (await userRes.json()) as {
        id?: unknown;
        login?: unknown;
        name?: unknown;
        avatar_url?: unknown;
      };
      const rawId =
        typeof userJson.id === "number" || typeof userJson.id === "string"
          ? String(userJson.id).trim()
          : "";
      if (!rawId) {
        return {
          ok: false,
          status: 502,
          code: "profile_fetch_failed",
          message: "GitHub user ID missing.",
        };
      }

      const username =
        typeof userJson.login === "string" && userJson.login.trim()
          ? cleanDisplayName(userJson.login, "")
          : null;
      const displayName = cleanDisplayName(userJson.name ?? username, "GitHub Reader");
      const avatarUrl = sanitizeSafeUrl(
        typeof userJson.avatar_url === "string" ? userJson.avatar_url : null,
      );

      return {
        ok: true,
        profile: {
          provider: "github",
          providerUserId: rawId,
          providerUsername: username || null,
          displayName,
          avatarUrl,
          emailHash: null,
        },
      };
    } catch {
      return {
        ok: false,
        status: 502,
        code: "profile_fetch_failed",
        message: "GitHub profile fetch timed out or failed.",
      };
    }
  }

  // Google OAuth 2.0 + OIDC userinfo
  const tokenBody = new URLSearchParams();
  tokenBody.set("client_id", creds.clientId);
  tokenBody.set("client_secret", creds.clientSecret);
  tokenBody.set("code", input.code);
  tokenBody.set("redirect_uri", input.redirectUri);
  tokenBody.set("grant_type", "authorization_code");
  tokenBody.set("code_verifier", input.codeVerifier);

  let accessToken = "";
  try {
    const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!tokenRes.ok) {
      return {
        ok: false,
        status: 502,
        code: "token_exchange_failed",
        message: "Google token exchange failed.",
      };
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: unknown };
    if (typeof tokenJson.access_token !== "string" || !tokenJson.access_token.trim()) {
      return {
        ok: false,
        status: 502,
        code: "token_exchange_failed",
        message: "Google access token missing.",
      };
    }
    accessToken = tokenJson.access_token.trim();
  } catch {
    return {
      ok: false,
      status: 502,
      code: "token_exchange_failed",
      message: "Google token exchange timed out or failed.",
    };
  }

  try {
    const userRes = await fetchImpl("https://openidconnect.googleapis.com/v1/userinfo", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!userRes.ok) {
      return {
        ok: false,
        status: 502,
        code: "profile_fetch_failed",
        message: "Google userinfo fetch failed.",
      };
    }
    const userJson = (await userRes.json()) as {
      sub?: unknown;
      name?: unknown;
      picture?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };
    const sub = typeof userJson.sub === "string" ? userJson.sub.trim() : "";
    if (!sub) {
      return {
        ok: false,
        status: 502,
        code: "profile_fetch_failed",
        message: "Google user sub missing.",
      };
    }

    const email =
      typeof userJson.email === "string" && userJson.email.trim()
        ? userJson.email.trim().toLowerCase()
        : null;
    const emailHash = email && userJson.email_verified === true ? await sha256Hex(email) : null;
    const username = email ? cleanDisplayName(email.split("@")[0], "") : null;
    const displayName = cleanDisplayName(userJson.name ?? username, "Google Reader");
    const avatarUrl = sanitizeSafeUrl(
      typeof userJson.picture === "string" ? userJson.picture : null,
    );

    return {
      ok: true,
      profile: {
        provider: "google",
        providerUserId: sub,
        providerUsername: username || null,
        displayName,
        avatarUrl,
        emailHash,
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: "profile_fetch_failed",
      message: "Google userinfo fetch timed out or failed.",
    };
  }
}
