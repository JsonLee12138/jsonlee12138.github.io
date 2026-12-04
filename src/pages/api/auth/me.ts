import type { APIRoute } from "astro";
import { type BlogEnv, resolveWorkerRuntime } from "../../../lib/db/env";
import { resolveSessionFromRequest } from "../../../lib/security/session";

export const prerender = false;

const NO_STORE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

export async function handleAuthMeGet(
  request: Request,
  env: BlogEnv,
  options?: { now?: () => Date },
): Promise<Response> {
  if (!env.DB) {
    return new Response(JSON.stringify({ authenticated: false, user: null }), {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  }

  try {
    const session = await resolveSessionFromRequest(request, env, options);
    if (!session) {
      return new Response(JSON.stringify({ authenticated: false, user: null }), {
        status: 200,
        headers: NO_STORE_HEADERS,
      });
    }

    return new Response(
      JSON.stringify({
        authenticated: true,
        user: {
          id: session.userId,
          displayName: session.displayName,
          avatarUrl: session.avatarUrl,
          provider: session.provider,
        },
      }),
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      },
    );
  } catch {
    return new Response(JSON.stringify({ authenticated: false, user: null }), {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  }
}

export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = await resolveWorkerRuntime(locals);
  return handleAuthMeGet(request, env);
};
