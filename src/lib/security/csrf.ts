/**
 * Strict same-origin CSRF guard aligned with `env.SITE_ORIGIN`
 * and local development `localhost` / `127.0.0.1` origins.
 */

import type { BlogEnv } from "../db/env";

const DEFAULT_SITE_ORIGIN = "https://jsonlee12138.com";

export interface OriginCheckResult {
  ok: boolean;
  origin: string | null;
  reason?: string;
}

function isLocalhostHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function parseUrlOrigin(raw: string | undefined | null): URL | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "null") {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === "null") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isAllowedOrigin(
  originHeader: string | null,
  siteOrigin?: string,
  requestUrl?: string,
): boolean {
  const parsedOrigin = parseUrlOrigin(originHeader);
  if (!parsedOrigin) {
    return false;
  }

  const configuredOrigin = parseUrlOrigin(siteOrigin || DEFAULT_SITE_ORIGIN);
  if (configuredOrigin && parsedOrigin.origin === configuredOrigin.origin) {
    return true;
  }

  const parsedRequest = parseUrlOrigin(requestUrl);
  const isDevRequest = parsedRequest ? isLocalhostHost(parsedRequest.hostname) : false;
  const isDevSiteOrigin = configuredOrigin ? isLocalhostHost(configuredOrigin.hostname) : false;

  if (!isDevRequest && !isDevSiteOrigin) {
    return false;
  }

  return (
    (parsedOrigin.protocol === "http:" || parsedOrigin.protocol === "https:") &&
    isLocalhostHost(parsedOrigin.hostname)
  );
}

export function verifySameOrigin(
  request: Request,
  env: Pick<BlogEnv, "SITE_ORIGIN">,
): OriginCheckResult {
  const originHeader = request.headers.get("Origin");
  if (!originHeader) {
    return {
      ok: false,
      origin: null,
      reason: "Missing Origin header.",
    };
  }

  if (!isAllowedOrigin(originHeader, env.SITE_ORIGIN, request.url)) {
    return {
      ok: false,
      origin: originHeader,
      reason: "Origin header does not match allowed site origin.",
    };
  }

  return {
    ok: true,
    origin: originHeader,
  };
}
