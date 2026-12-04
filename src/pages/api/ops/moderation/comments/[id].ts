import type { APIRoute } from "astro";
import { env as workerEnv } from "cloudflare:workers";
import type { BlogEnv } from "../../../../../lib/db/env";
import {
  authorizeOpsRequest,
  getModerationCommentDetail,
  opsJsonResponse,
} from "../../../../../lib/moderation/actions";

export const prerender = false;

export async function handleOpsCommentDetailGet(
  request: Request,
  commentId: string | undefined,
  env: BlogEnv,
): Promise<Response> {
  const auth = await authorizeOpsRequest(request, env);
  if (auth instanceof Response) {
    return auth;
  }

  const id = commentId?.trim() ?? "";
  if (!id) {
    return opsJsonResponse({ ok: false, error: "Comment ID is required." }, 400);
  }

  const result = await getModerationCommentDetail(id, env);
  if (!result.ok) {
    return opsJsonResponse({ ok: false, error: result.error }, result.status);
  }

  return opsJsonResponse(result, 200);
}

export const GET: APIRoute = async ({ request, params }) => {
  return handleOpsCommentDetailGet(request, params.id, workerEnv as unknown as BlogEnv);
};
