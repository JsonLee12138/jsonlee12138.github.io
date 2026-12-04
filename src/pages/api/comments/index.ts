import type { APIRoute } from "astro";
import { readUnifiedComments, type CommentsReadResult } from "../../../lib/db/comments-read";
import type { BlogEnv } from "../../../lib/db/env";
import { stripControlChars } from "../../../lib/security/sanitize";

export const prerender = false;

const VALID_COMMENT_SLUG_RE = /^(?:weekly|essays|products)\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const NO_STORE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

export function isValidCommentSlug(rawSlug: string | null | undefined): rawSlug is string {
  if (typeof rawSlug !== "string") {
    return false;
  }
  const trimmed = rawSlug.trim();
  if (!trimmed || trimmed.includes("..")) {
    return false;
  }
  return VALID_COMMENT_SLUG_RE.test(trimmed);
}

function emptyDegradedResult(): CommentsReadResult {
  return {
    items: [],
    meta: {
      total: 0,
      d1Count: 0,
      githubCount: 0,
      discussionUrl: null,
      githubDegraded: true,
    },
  };
}

interface WorkerRuntimeContext {
  env: BlogEnv;
  ctx?: Pick<ExecutionContext, "waitUntil">;
}

async function resolveWorkerContext(locals: unknown): Promise<WorkerRuntimeContext> {
  const localsObj =
    locals && typeof locals === "object" ? (locals as Record<string, unknown>) : null;
  const cfContext =
    localsObj && "cfContext" in localsObj
      ? (localsObj.cfContext as ExecutionContext | undefined)
      : undefined;

  if (localsObj && "env" in localsObj && localsObj.env && typeof localsObj.env === "object") {
    return {
      env: localsObj.env as BlogEnv,
      ctx: cfContext,
    };
  }

  try {
    const cfWorkers = await import("cloudflare:workers");
    return {
      env: ((cfWorkers as { env?: BlogEnv }).env ?? {}) as BlogEnv,
      ctx: cfContext,
    };
  } catch {
    return {
      env: {},
      ctx: cfContext,
    };
  }
}

export const GET: APIRoute = async ({ request, locals }) => {
  const url = new URL(request.url);
  const rawSlug = url.searchParams.get("slug");

  if (!isValidCommentSlug(rawSlug)) {
    return new Response(JSON.stringify({ error: "Invalid slug parameter" }), {
      status: 400,
      headers: NO_STORE_HEADERS,
    });
  }

  const slug = rawSlug.trim();
  const rawTerm = url.searchParams.get("term");
  const discussionTerm =
    typeof rawTerm === "string" && rawTerm.trim()
      ? stripControlChars(rawTerm).trim().slice(0, 256)
      : slug;

  const { env, ctx } = await resolveWorkerContext(locals);
  if (!env.DB) {
    return new Response(JSON.stringify(emptyDegradedResult()), {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  }

  try {
    const result = await readUnifiedComments(
      { slug, discussionTerm },
      env,
      ctx ? { ctx } : undefined,
    );
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch {
    return new Response(JSON.stringify(emptyDegradedResult()), {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  }
};
