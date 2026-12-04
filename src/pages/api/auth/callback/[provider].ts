import type { APIRoute } from "astro";
import { type BlogEnv, resolveWorkerRuntime } from "../../../../lib/db/env";
import { upsertOAuthUser } from "../../../../lib/db/users";
import {
  clearOAuthTxCookie,
  exchangeOAuthCodeAndFetchProfile,
  isOAuthProvider,
  type OAuthOptions,
  resolveOAuthRedirectUri,
  sanitizeReturnTo,
  verifyOAuthCallbackTx,
} from "../../../../lib/security/oauth";
import {
  createUserSession,
  serializeSessionCookie,
  shouldUseSecureCookie,
} from "../../../../lib/security/session";

export const prerender = false;

export interface OAuthCallbackOptions extends OAuthOptions {
  generateId?: () => string;
  generateToken?: () => string;
}

function buildErrorResponse(
  status: number,
  code: string,
  message: string,
  clearTxCookieHeader: string,
): Response {
  return new Response(JSON.stringify({ ok: false, code, error: message }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": clearTxCookieHeader,
    },
  });
}

export async function handleOAuthCallbackGet(
  providerParam: string | undefined,
  request: Request,
  env: BlogEnv,
  options: OAuthCallbackOptions = {},
): Promise<Response> {
  const clearTxHeader = clearOAuthTxCookie(request, env);

  if (!isOAuthProvider(providerParam)) {
    return buildErrorResponse(
      404,
      "unsupported_provider",
      "Unsupported OAuth provider.",
      clearTxHeader,
    );
  }

  if (!env.DB) {
    return buildErrorResponse(
      503,
      "database_unavailable",
      "D1 binding `DB` is not configured.",
      clearTxHeader,
    );
  }

  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return buildErrorResponse(
      400,
      "provider_error",
      "OAuth authorization was denied or failed.",
      clearTxHeader,
    );
  }

  const code = url.searchParams.get("code")?.trim() || "";
  const state = url.searchParams.get("state");

  const txResult = await verifyOAuthCallbackTx({
    provider: providerParam,
    request,
    env,
    state,
    now: options.now,
  });

  if (!txResult.ok) {
    return buildErrorResponse(txResult.status, txResult.code, txResult.message, clearTxHeader);
  }

  if (!code) {
    return buildErrorResponse(400, "missing_code", "Missing authorization code.", clearTxHeader);
  }

  const redirectUri = resolveOAuthRedirectUri(providerParam, request, env);
  const profileResult = await exchangeOAuthCodeAndFetchProfile(
    {
      provider: providerParam,
      code,
      codeVerifier: txResult.tx.codeVerifier,
      redirectUri,
      env,
    },
    options,
  );

  if (!profileResult.ok) {
    return buildErrorResponse(
      profileResult.status,
      profileResult.code,
      profileResult.message,
      clearTxHeader,
    );
  }

  const user = await upsertOAuthUser(env, profileResult.profile, {
    now: options.now,
    generateId: options.generateId,
  });

  const session = await createUserSession(env, user.userId, {
    now: options.now,
    generateId: options.generateId,
    generateToken: options.generateToken,
  });

  const sessionCookieHeader = serializeSessionCookie(session.rawToken, {
    secure: shouldUseSecureCookie(request, env),
  });

  const safeTarget = sanitizeReturnTo(txResult.tx.returnTo, "/");
  const headers = new Headers({
    Location: safeTarget,
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", clearTxHeader);
  headers.append("Set-Cookie", sessionCookieHeader);

  return new Response(null, {
    status: 302,
    headers,
  });
}

export const GET: APIRoute = async ({ params, request, locals }) => {
  const { env } = await resolveWorkerRuntime(locals);
  return handleOAuthCallbackGet(params.provider, request, env);
};
