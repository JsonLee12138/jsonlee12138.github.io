import type { APIRoute } from "astro";
import { type BlogEnv, resolveWorkerRuntime } from "../../../lib/db/env";
import { createOAuthStartResponse, type OAuthOptions } from "../../../lib/security/oauth";

export const prerender = false;

export async function handleGithubAuthGet(
  request: Request,
  env: BlogEnv,
  options?: OAuthOptions,
): Promise<Response> {
  return createOAuthStartResponse("github", request, env, options);
}

export const GET: APIRoute = async ({ request, locals }) => {
  const { env } = await resolveWorkerRuntime(locals);
  return handleGithubAuthGet(request, env);
};
