import type { BlogEnv } from "../db/env";
import { sanitizeName, type PresenceAuthUser } from "./protocol";

export const PRESENCE_ROOM_NAME = "living-room-v1";
export const PRESENCE_HEADER_PREFIX = "x-presence-";
export const HEADER_PRESENCE_IP_HASH = "X-Presence-Ip-Hash";
export const HEADER_PRESENCE_AUTH_USER = "X-Presence-Auth-User";

const DEFAULT_SITE_ORIGIN = "https://jsonlee12138.com";
const DEV_IP_HASH_FALLBACK = "blog-presence-dev-fallback-secret";
const LOCAL_DEV_CLIENT_IP = "local-dev-anonymous";

export type PresenceUpgradeEnv = Pick<BlogEnv, "CURSOR_ROOM" | "SITE_ORIGIN" | "IP_HASH_SECRET">;

export type PresenceAuthResolver = (
  request: Request,
  env: PresenceUpgradeEnv,
) => Promise<PresenceAuthUser | null>;

export interface PresenceUpgradeOptions {
  resolveAuthUser?: PresenceAuthResolver;
}

export function isAllowedPresenceOrigin(originHeader: string | null, siteOrigin?: string): boolean {
  if (!originHeader) {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  if (parsedOrigin.origin === "null") {
    return false;
  }

  if (
    parsedOrigin.protocol === "http:" &&
    (parsedOrigin.hostname === "localhost" || parsedOrigin.hostname === "127.0.0.1")
  ) {
    return true;
  }

  const configured = (siteOrigin || DEFAULT_SITE_ORIGIN).trim();
  try {
    const allowed = new URL(configured);
    return parsedOrigin.origin === allowed.origin;
  } catch {
    return false;
  }
}

/**
 * Remove all inbound `x-presence-*` headers (case-insensitive) so clients can never
 * forge Worker-trusted identity or IP-hash headers to the Durable Object.
 */
export function stripPresenceHeaders(headers: Headers): Headers {
  const sanitized = new Headers(headers);
  for (const key of Array.from(sanitized.keys())) {
    if (key.toLowerCase().startsWith(PRESENCE_HEADER_PREFIX)) {
      sanitized.delete(key);
    }
  }
  return sanitized;
}

export async function computePresenceIpHash(
  clientIp: string,
  secret: string | undefined,
): Promise<string> {
  const keyMaterial = (secret && secret.trim()) || DEV_IP_HASH_FALLBACK;
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(clientIp));
  const bytes = new Uint8Array(signature);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
    if (hex.length >= 16) {
      break;
    }
  }
  return hex.slice(0, 16);
}

export async function handlePresenceUpgrade(
  request: Request,
  env: PresenceUpgradeEnv,
  options?: PresenceUpgradeOptions,
): Promise<Response> {
  if (request.method !== "GET") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET", "Cache-Control": "no-store" },
    });
  }

  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket") {
    return new Response("Expected WebSocket upgrade", {
      status: 426,
      headers: { Upgrade: "websocket", "Cache-Control": "no-store" },
    });
  }

  if (!isAllowedPresenceOrigin(request.headers.get("Origin"), env.SITE_ORIGIN)) {
    return new Response("Forbidden origin", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!env.CURSOR_ROOM) {
    return new Response("Presence service unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const forwardedHeaders = stripPresenceHeaders(request.headers);
  const clientIp = request.headers.get("CF-Connecting-IP")?.trim() || LOCAL_DEV_CLIENT_IP;
  const ipHash = await computePresenceIpHash(clientIp, env.IP_HASH_SECRET);
  forwardedHeaders.set(HEADER_PRESENCE_IP_HASH, ipHash);

  if (options?.resolveAuthUser) {
    try {
      const authUser = await options.resolveAuthUser(request, env);
      if (authUser && typeof authUser.userId === "string" && authUser.userId.trim()) {
        const displayName = sanitizeName(authUser.displayName) ?? "Member";
        forwardedHeaders.set(
          HEADER_PRESENCE_AUTH_USER,
          JSON.stringify({ userId: authUser.userId.trim().slice(0, 64), displayName }),
        );
      }
    } catch {
      // Session lookup failures fall back safely to anonymous guest identity.
    }
  }

  const roomId = env.CURSOR_ROOM.idFromName(PRESENCE_ROOM_NAME);
  const stub = env.CURSOR_ROOM.get(roomId);
  const forwardedRequest = new Request(request.url, {
    method: request.method,
    headers: forwardedHeaders,
  });

  return stub.fetch(forwardedRequest);
}
