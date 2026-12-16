import type { APIRoute } from "astro";
import { type BlogEnv, resolveWorkerRuntime } from "../../../lib/db/env";
import { sanitizeName } from "../../../lib/presence/protocol";
import { verifySameOrigin } from "../../../lib/security/csrf";
import { resolveSessionFromRequest } from "../../../lib/security/session";

export const prerender = false;

const NO_STORE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

export interface PublicAuthMetadata {
  providers: {
    github: boolean;
    google: boolean;
  };
  turnstileSiteKey: string;
}

export function resolvePublicAuthMetadata(env: BlogEnv): PublicAuthMetadata {
  return {
    providers: {
      github: Boolean(env.GITHUB_CLIENT_ID?.trim() && env.GITHUB_CLIENT_SECRET?.trim()),
      google: Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()),
    },
    turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() ?? "",
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export async function handleAuthMeGet(
  request: Request,
  env: BlogEnv,
  options?: { now?: () => Date },
): Promise<Response> {
  const meta = resolvePublicAuthMetadata(env);
  if (!env.DB) {
    return jsonResponse({ authenticated: false, user: null, ...meta });
  }

  try {
    const session = await resolveSessionFromRequest(request, env, options);
    if (!session) {
      return jsonResponse({ authenticated: false, user: null, ...meta });
    }

    return jsonResponse({
      authenticated: true,
      user: {
        id: session.userId,
        displayName: session.displayName,
        avatarUrl: session.avatarUrl,
        provider: session.provider,
      },
      ...meta,
    });
  } catch {
    return jsonResponse({ authenticated: false, user: null, ...meta });
  }
}

export async function handleAuthMePatch(
  request: Request,
  env: BlogEnv,
  options?: { now?: () => Date },
): Promise<Response> {
  const meta = resolvePublicAuthMetadata(env);
  const csrf = verifySameOrigin(request, env);
  if (!csrf.ok) {
    return jsonResponse({ error: csrf.reason ?? "Invalid request origin." }, 403);
  }

  if (!env.DB) {
    return jsonResponse({ error: "D1 binding `DB` is not configured." }, 503);
  }

  const session = await resolveSessionFromRequest(request, env, options);
  if (!session) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  let body: { displayName?: unknown } | null = null;
  try {
    body = (await request.json()) as { displayName?: unknown };
  } catch {
    return jsonResponse({ error: "Invalid JSON payload." }, 400);
  }

  const cleanName = sanitizeName(typeof body?.displayName === "string" ? body.displayName : null);
  if (!cleanName) {
    return jsonResponse({ error: "Display name must be 1 to 20 printable characters." }, 400);
  }

  const nowIso = (options?.now ?? (() => new Date()))().toISOString();
  await env.DB.prepare(`UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?`)
    .bind(cleanName, nowIso, session.userId)
    .run();

  return jsonResponse({
    authenticated: true,
    user: {
      id: session.userId,
      displayName: cleanName,
      avatarUrl: session.avatarUrl,
      provider: session.provider,
    },
    ...meta,
  });
}

export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = await resolveWorkerRuntime(locals);
  return handleAuthMeGet(request, env);
};

export const PATCH: APIRoute = async ({ request, locals }) => {
  const { env } = await resolveWorkerRuntime(locals);
  return handleAuthMePatch(request, env);
};
