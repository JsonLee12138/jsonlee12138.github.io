import type { APIRoute } from "astro";
import { env as workerEnv } from "cloudflare:workers";
import type { BlogEnv } from "../../../../lib/db/env";
import {
  authorizeOpsRequest,
  listPendingModerationComments,
  opsJsonResponse,
} from "../../../../lib/moderation/actions";

export const prerender = false;

const VALID_STATES = new Set(["queued", "need_human", "degraded_pending"]);

export async function handleOpsPendingGet(request: Request, env: BlogEnv): Promise<Response> {
  const auth = await authorizeOpsRequest(request, env);
  if (auth instanceof Response) {
    return auth;
  }

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const offsetParam = url.searchParams.get("offset");
  const stateParam = url.searchParams.get("state");

  const limit = limitParam !== null ? Number.parseInt(limitParam, 10) : undefined;
  const offset = offsetParam !== null ? Number.parseInt(offsetParam, 10) : undefined;

  if (stateParam !== null && !VALID_STATES.has(stateParam)) {
    return opsJsonResponse({ ok: false, error: "Invalid `state` filter parameter." }, 400);
  }

  const data = await listPendingModerationComments(env, {
    limit: limit !== undefined && Number.isFinite(limit) ? limit : undefined,
    offset: offset !== undefined && Number.isFinite(offset) ? offset : undefined,
    state: (stateParam as "queued" | "need_human" | "degraded_pending" | null) ?? undefined,
  });

  return opsJsonResponse({ ok: true, ...data }, 200);
}

export const GET: APIRoute = async ({ request }) => {
  return handleOpsPendingGet(request, workerEnv as unknown as BlogEnv);
};
