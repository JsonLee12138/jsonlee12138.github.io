import type { APIRoute } from "astro";
import { env as workerEnv } from "cloudflare:workers";
import type { BlogEnv } from "../../../../lib/db/env";
import {
  authorizeOpsRequest,
  getModerationStats,
  opsJsonResponse,
} from "../../../../lib/moderation/actions";

export const prerender = false;

export async function handleOpsStatsGet(request: Request, env: BlogEnv): Promise<Response> {
  const auth = await authorizeOpsRequest(request, env);
  if (auth instanceof Response) {
    return auth;
  }

  const stats = await getModerationStats(env);
  return opsJsonResponse({ ok: true, stats }, 200);
}

export const GET: APIRoute = async ({ request }) => {
  return handleOpsStatsGet(request, workerEnv as unknown as BlogEnv);
};
