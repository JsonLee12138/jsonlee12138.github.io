import type { APIRoute } from "astro";
import { type BlogEnv, resolveWorkerRuntime } from "../../../lib/db/env";
import { verifySameOrigin } from "../../../lib/security/csrf";
import {
  clearSessionCookie,
  revokeUserSession,
  shouldUseSecureCookie,
} from "../../../lib/security/session";

export const prerender = false;

const NO_STORE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

export async function handleAuthLogoutPost(
  request: Request,
  env: BlogEnv,
  options?: { now?: () => Date },
): Promise<Response> {
  const originCheck = verifySameOrigin(request, env);
  if (!originCheck.ok) {
    return new Response(
      JSON.stringify({ ok: false, error: originCheck.reason ?? "Forbidden origin." }),
      {
        status: 403,
        headers: NO_STORE_HEADERS,
      },
    );
  }

  await revokeUserSession(request, env, options);

  return new Response(JSON.stringify({ ok: true, authenticated: false }), {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Set-Cookie": clearSessionCookie({
        secure: shouldUseSecureCookie(request, env),
      }),
    },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const { env } = await resolveWorkerRuntime(locals);
  return handleAuthLogoutPost(request, env);
};
