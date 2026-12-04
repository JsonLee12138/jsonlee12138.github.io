import type { APIRoute } from "astro";
import { readUnifiedComments, type CommentsReadResult } from "../../../lib/db/comments-read";
import type { BlogEnv } from "../../../lib/db/env";
import { isPublishedEntry, resolveEditorialSlug } from "../../../lib/editorial";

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

export interface ContentCommentTarget {
  exists: boolean;
  discussionTerm: string;
}

export type ContentTargetResolver = (slug: string) => Promise<ContentCommentTarget | null>;

interface WorkerRuntimeContext {
  env: BlogEnv;
  ctx?: Pick<ExecutionContext, "waitUntil">;
  resolveTarget?: ContentTargetResolver;
}

let cachedContentTermMapPromise: Promise<Map<string, string> | null> | null = null;

async function loadTrustedContentTermMap(): Promise<Map<string, string> | null> {
  if (cachedContentTermMapPromise) {
    return cachedContentTermMapPromise;
  }

  cachedContentTermMapPromise = (async () => {
    try {
      const { getCollection } = await import("astro:content");
      const [weeklyEntries, essayEntries, productEntries] = await Promise.all([
        getCollection("weekly"),
        getCollection("essays"),
        getCollection("products"),
      ]);

      const map = new Map<string, string>();

      for (const entry of weeklyEntries) {
        if (!isPublishedEntry(entry)) continue;
        const canonicalSlug = `weekly/${resolveEditorialSlug(entry.id)}`;
        const explicitTerm = entry.data.githubDiscussionTerm?.trim();
        if (explicitTerm || !map.has(canonicalSlug)) {
          map.set(canonicalSlug, explicitTerm || canonicalSlug);
        }
      }

      for (const entry of essayEntries) {
        if (!isPublishedEntry(entry)) continue;
        const canonicalSlug = `essays/${resolveEditorialSlug(entry.id)}`;
        const explicitTerm = entry.data.githubDiscussionTerm?.trim();
        if (explicitTerm || !map.has(canonicalSlug)) {
          map.set(canonicalSlug, explicitTerm || canonicalSlug);
        }
      }

      for (const entry of productEntries) {
        const canonicalSlug = `products/${entry.data.slug.trim()}`;
        if (!map.has(canonicalSlug)) {
          map.set(canonicalSlug, canonicalSlug);
        }
      }

      return map;
    } catch {
      return null;
    }
  })();

  return cachedContentTermMapPromise;
}

async function resolveTrustedTarget(
  slug: string,
  customResolver?: ContentTargetResolver,
): Promise<ContentCommentTarget> {
  if (customResolver) {
    const resolved = await customResolver(slug);
    return resolved ?? { exists: false, discussionTerm: slug };
  }

  const termMap = await loadTrustedContentTermMap();
  if (!termMap) {
    // Pure Node unit tests without astro:content virtual module
    return { exists: true, discussionTerm: slug };
  }

  const term = termMap.get(slug);
  if (!term) {
    return { exists: false, discussionTerm: slug };
  }
  return { exists: true, discussionTerm: term };
}

async function resolveWorkerContext(locals: unknown): Promise<WorkerRuntimeContext> {
  const localsObj =
    locals && typeof locals === "object" ? (locals as Record<string, unknown>) : null;
  const cfContext =
    localsObj && "cfContext" in localsObj
      ? (localsObj.cfContext as ExecutionContext | undefined)
      : undefined;
  const resolveTarget =
    localsObj && typeof localsObj.resolveContentTarget === "function"
      ? (localsObj.resolveContentTarget as ContentTargetResolver)
      : undefined;

  if (localsObj && "env" in localsObj && localsObj.env && typeof localsObj.env === "object") {
    return {
      env: localsObj.env as BlogEnv,
      ctx: cfContext,
      resolveTarget,
    };
  }

  try {
    const cfWorkers = await import("cloudflare:workers");
    return {
      env: ((cfWorkers as { env?: BlogEnv }).env ?? {}) as BlogEnv,
      ctx: cfContext,
      resolveTarget,
    };
  } catch {
    return {
      env: {},
      ctx: cfContext,
      resolveTarget,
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
  const { env, ctx, resolveTarget } = await resolveWorkerContext(locals);
  const target = await resolveTrustedTarget(slug, resolveTarget);

  if (!target.exists) {
    return new Response(JSON.stringify({ error: "Unknown content slug" }), {
      status: 404,
      headers: NO_STORE_HEADERS,
    });
  }

  if (!env.DB) {
    return new Response(JSON.stringify(emptyDegradedResult()), {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  }

  try {
    const result = await readUnifiedComments(
      { slug, discussionTerm: target.discussionTerm },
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
