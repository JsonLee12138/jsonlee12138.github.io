import type { APIRoute } from "astro";
import { env as workerEnv } from "cloudflare:workers";
import type { BlogEnv } from "../../../../../../lib/db/env";
import {
  applyOpsModerationDecision,
  authorizeOpsRequest,
  OpsDecisionBodySchema,
  opsJsonResponse,
} from "../../../../../../lib/moderation/actions";

export const prerender = false;

export async function handleOpsCommentDecisionPost(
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return opsJsonResponse({ ok: false, error: "Request body must be valid JSON." }, 400);
  }

  const parsed = OpsDecisionBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return opsJsonResponse(
      {
        ok: false,
        error: "Invalid moderation decision payload.",
        issues: parsed.error.issues.map((issue) => issue.message),
      },
      400,
    );
  }

  const result = await applyOpsModerationDecision(id, parsed.data, env, {
    defaultActorRef: auth.actorRef,
  });

  if (!result.ok) {
    return opsJsonResponse({ ok: false, error: result.error }, result.status);
  }

  return opsJsonResponse(result, 200);
}

export const POST: APIRoute = async ({ request, params }) => {
  return handleOpsCommentDecisionPost(request, params.id, workerEnv as unknown as BlogEnv);
};
