/**
 * Server-side Cloudflare Turnstile `siteverify` guard (Fail-Closed).
 *
 * Security invariants:
 * - Enforces a strict 5-second timeout via `AbortSignal.timeout(5000)`.
 * - Fails closed on missing secret, missing/oversized token, network/timeout error,
 *   or `success !== true`.
 * - Strictly verifies that `hostname` returned by Turnstile matches `env.SITE_ORIGIN`
 *   hostname, or `localhost` / `127.0.0.1` only when operating in local development.
 */

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const DEFAULT_SITE_ORIGIN = "https://jsonlee12138.com";
export const TURNSTILE_TIMEOUT_MS = 5000;
const MAX_TURNSTILE_TOKEN_LENGTH = 2048;
const RFC4122_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface TurnstileVerifyInput {
  token: string | null | undefined;
  secretKey: string | undefined;
  siteOrigin?: string;
  requestUrl?: string;
  remoteIp?: string | null;
  idempotencyKey?: string;
}

export interface TurnstileVerifyOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export type TurnstileVerifyFailureReason =
  | "missing_secret"
  | "missing_token"
  | "invalid_token"
  | "timeout"
  | "network_error"
  | "http_error"
  | "verification_failed"
  | "missing_hostname"
  | "hostname_mismatch";

export interface TurnstileVerifyResult {
  ok: boolean;
  hostname: string | null;
  reason?: TurnstileVerifyFailureReason;
  errorCodes?: string[];
}

interface TurnstileSiteverifyResponse {
  success?: unknown;
  hostname?: unknown;
  "error-codes"?: unknown;
}

function isLocalhostHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function tryParseUrl(raw: string | undefined): URL | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

export function isTurnstileHostnameAllowed(
  returnedHostname: string | null | undefined,
  siteOrigin?: string,
  requestUrl?: string,
): boolean {
  if (typeof returnedHostname !== "string") {
    return false;
  }
  const actual = returnedHostname.trim().toLowerCase();
  if (!actual) {
    return false;
  }

  const configuredUrl =
    tryParseUrl(siteOrigin || DEFAULT_SITE_ORIGIN) ?? new URL(DEFAULT_SITE_ORIGIN);
  const expectedHostname = configuredUrl.hostname.toLowerCase();
  if (actual === expectedHostname) {
    return true;
  }

  const parsedRequest = tryParseUrl(requestUrl);
  const isDevRequest = parsedRequest ? isLocalhostHost(parsedRequest.hostname) : false;
  const isDevSiteOrigin = isLocalhostHost(configuredUrl.hostname);

  return (isDevRequest || isDevSiteOrigin) && isLocalhostHost(actual);
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const name = (err as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

export async function verifyTurnstileToken(
  input: TurnstileVerifyInput,
  options: TurnstileVerifyOptions = {},
): Promise<TurnstileVerifyResult> {
  const secretKey = input.secretKey?.trim();
  if (!secretKey) {
    return { ok: false, hostname: null, reason: "missing_secret" };
  }

  if (typeof input.token !== "string") {
    return { ok: false, hostname: null, reason: "missing_token" };
  }
  const token = input.token.trim();
  if (!token) {
    return { ok: false, hostname: null, reason: "missing_token" };
  }
  if (token.length > MAX_TURNSTILE_TOKEN_LENGTH) {
    return { ok: false, hostname: null, reason: "invalid_token" };
  }

  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return { ok: false, hostname: null, reason: "network_error" };
  }

  const timeoutMs =
    options.timeoutMs !== undefined && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : TURNSTILE_TIMEOUT_MS;

  const form = new URLSearchParams();
  form.set("secret", secretKey);
  form.set("response", token);
  const trimmedRemoteIp = input.remoteIp?.trim();
  if (trimmedRemoteIp && (trimmedRemoteIp.includes(".") || trimmedRemoteIp.includes(":"))) {
    form.set("remoteip", trimmedRemoteIp);
  }
  const trimmedIdem = input.idempotencyKey?.trim();
  if (trimmedIdem && RFC4122_UUID_RE.test(trimmedIdem)) {
    form.set("idempotency_key", trimmedIdem);
  }

  let response: Response;
  try {
    response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    return {
      ok: false,
      hostname: null,
      reason: isTimeoutError(err) ? "timeout" : "network_error",
    };
  }

  if (!response.ok) {
    return { ok: false, hostname: null, reason: "http_error" };
  }

  let parsed: TurnstileSiteverifyResponse;
  try {
    parsed = (await response.json()) as TurnstileSiteverifyResponse;
  } catch {
    return { ok: false, hostname: null, reason: "verification_failed" };
  }

  const errorCodes = Array.isArray(parsed["error-codes"])
    ? parsed["error-codes"].filter((item): item is string => typeof item === "string")
    : undefined;

  const hostname =
    typeof parsed.hostname === "string" && parsed.hostname.trim()
      ? parsed.hostname.trim().toLowerCase()
      : null;

  if (parsed.success !== true) {
    return {
      ok: false,
      hostname,
      reason: "verification_failed",
      errorCodes,
    };
  }

  if (!hostname) {
    return {
      ok: false,
      hostname: null,
      reason: "missing_hostname",
      errorCodes,
    };
  }

  if (!isTurnstileHostnameAllowed(hostname, input.siteOrigin, input.requestUrl)) {
    return {
      ok: false,
      hostname,
      reason: "hostname_mismatch",
      errorCodes,
    };
  }

  return {
    ok: true,
    hostname,
    errorCodes,
  };
}
