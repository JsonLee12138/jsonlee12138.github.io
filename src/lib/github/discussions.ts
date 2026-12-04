import type { BlogEnv } from "../db/env";
import { sanitizeCommentMarkdown, sanitizeSafeUrl } from "../security/sanitize";

export const DEFAULT_GITHUB_REPO = "JsonLee12138/jsonlee12138.github.io";
export const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";
export const GITHUB_GRAPHQL_TIMEOUT_MS = 5000;

export type CommentSource = "d1" | "github";
export type CommentAuthorType = "anonymous" | "github" | "google";

export interface UnifiedCommentReply {
  id: string;
  source: CommentSource;
  authorType: CommentAuthorType;
  authorName: string;
  authorAvatarUrl: string | null;
  authorUrl: string | null;
  bodyHtml: string;
  viaUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UnifiedComment extends UnifiedCommentReply {
  replies: UnifiedCommentReply[];
}

export type GithubDiscussionFailureReason =
  | "missing_token"
  | "invalid_repo"
  | "http_error"
  | "graphql_error"
  | "network_error";

export interface GithubDiscussionResult {
  ok: boolean;
  found: boolean;
  reason?: GithubDiscussionFailureReason;
  discussionNumber: number | null;
  discussionUrl: string | null;
  etag: string | null;
  comments: UnifiedComment[];
}

export interface GithubDiscussionQueryInput {
  contentSlug: string;
  discussionTerm?: string;
}

export interface GithubDiscussionFetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const VALID_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const FIND_DISCUSSION_GRAPHQL = `
query FindDiscussionWithComments($query: String!) {
  search(query: $query, type: DISCUSSION, first: 10) {
    nodes {
      ... on Discussion {
        number
        title
        url
        comments(first: 100) {
          nodes {
            id
            url
            body
            createdAt
            updatedAt
            author {
              login
              avatarUrl
              url
            }
            replies(first: 50) {
              nodes {
                id
                url
                body
                createdAt
                updatedAt
                author {
                  login
                  avatarUrl
                  url
                }
              }
            }
          }
        }
      }
    }
  }
}
`;

interface GraphqlAuthorNode {
  login?: unknown;
  avatarUrl?: unknown;
  url?: unknown;
}

interface GraphqlReplyNode {
  id?: unknown;
  url?: unknown;
  body?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  author?: GraphqlAuthorNode | null;
}

interface GraphqlCommentNode extends GraphqlReplyNode {
  replies?: {
    nodes?: Array<GraphqlReplyNode | null> | null;
  } | null;
}

interface GraphqlDiscussionNode {
  number?: unknown;
  title?: unknown;
  url?: unknown;
  comments?: {
    nodes?: Array<GraphqlCommentNode | null> | null;
  } | null;
}

interface GraphqlSearchResponse {
  data?: {
    search?: {
      nodes?: Array<GraphqlDiscussionNode | null> | null;
    } | null;
  } | null;
  errors?: Array<{ message?: unknown }> | null;
}

function normalizeIsoTimestamp(value: unknown, fallback: string): string {
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return value;
  }
  return fallback;
}

function normalizeReplyNode(
  node: GraphqlReplyNode,
  fallbackUrl: string | null,
): UnifiedCommentReply | null {
  if (typeof node.id !== "string" || !node.id.trim()) {
    return null;
  }
  const nowFallback = new Date().toISOString();
  const createdAt = normalizeIsoTimestamp(node.createdAt, nowFallback);
  const updatedAt = normalizeIsoTimestamp(node.updatedAt, createdAt);
  const authorObj = node.author && typeof node.author === "object" ? node.author : null;
  const authorName =
    authorObj && typeof authorObj.login === "string" && authorObj.login.trim()
      ? authorObj.login.trim()
      : "ghost";
  const authorAvatarUrl =
    authorObj && typeof authorObj.avatarUrl === "string"
      ? sanitizeSafeUrl(authorObj.avatarUrl)
      : null;
  const authorUrl =
    authorObj && typeof authorObj.url === "string" ? sanitizeSafeUrl(authorObj.url) : null;
  const viaUrl = (typeof node.url === "string" ? sanitizeSafeUrl(node.url) : null) ?? fallbackUrl;
  const bodyMarkdown = typeof node.body === "string" ? node.body : "";

  return {
    id: `gh:${node.id}`,
    source: "github",
    authorType: "github",
    authorName,
    authorAvatarUrl,
    authorUrl,
    bodyHtml: sanitizeCommentMarkdown(bodyMarkdown),
    viaUrl,
    createdAt,
    updatedAt,
  };
}

function normalizeDiscussionTerm(term: string): string {
  return term
    .replace(/^\/+|\/+$/g, "")
    .trim()
    .toLowerCase();
}

function buildSearchCandidates(input: GithubDiscussionQueryInput): string[] {
  const candidates: string[] = [];
  const rawTerms = [input.discussionTerm, input.contentSlug];
  for (const raw of rawTerms) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
    const noLeadingSlash = trimmed.replace(/^\/+/, "");
    if (noLeadingSlash && !candidates.includes(noLeadingSlash)) {
      candidates.push(noLeadingSlash);
    }
  }
  return candidates;
}

function pickMatchingDiscussion(
  nodes: Array<GraphqlDiscussionNode | null>,
  candidates: string[],
): GraphqlDiscussionNode | null {
  const normalizedCandidates = new Set(candidates.map(normalizeDiscussionTerm));
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    if (typeof node.number !== "number" || typeof node.title !== "string") continue;
    if (normalizedCandidates.has(normalizeDiscussionTerm(node.title))) {
      return node;
    }
  }
  return null;
}

function sanitizeSearchTerm(term: string): string {
  return term.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

async function runDiscussionSearch(
  repo: string,
  term: string,
  token: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<
  | { ok: true; nodes: Array<GraphqlDiscussionNode | null>; etag: string | null }
  | { ok: false; reason: GithubDiscussionFailureReason }
> {
  const safeTerm = sanitizeSearchTerm(term);
  if (!safeTerm) {
    return { ok: true, nodes: [], etag: null };
  }
  const searchQuery = `repo:${repo} "${safeTerm}" in:title`;

  let response: Response;
  try {
    response = await fetchImpl(GITHUB_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/vnd.github+json",
        "User-Agent": "jsonlee-blog-edge-proxy",
      },
      body: JSON.stringify({
        query: FIND_DISCUSSION_GRAPHQL,
        variables: { query: searchQuery },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, reason: "network_error" };
  }

  if (!response.ok) {
    return { ok: false, reason: "http_error" };
  }

  let payload: GraphqlSearchResponse;
  try {
    payload = (await response.json()) as GraphqlSearchResponse;
  } catch {
    return { ok: false, reason: "graphql_error" };
  }

  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    return { ok: false, reason: "graphql_error" };
  }

  const nodes = payload.data?.search?.nodes ?? [];
  return {
    ok: true,
    nodes: Array.isArray(nodes) ? nodes : [],
    etag: response.headers.get("etag"),
  };
}

/**
 * Query GitHub Discussions GraphQL API from the Cloudflare Worker edge
 * using server-only credentials (`env.GITHUB_TOKEN`) and sanitize all content
 * through the same XSS firewall used by on-site D1 comments.
 */
export async function fetchGithubDiscussion(
  input: GithubDiscussionQueryInput,
  env: Pick<BlogEnv, "GITHUB_TOKEN" | "GITHUB_REPO">,
  options: GithubDiscussionFetchOptions = {},
): Promise<GithubDiscussionResult> {
  const token = env.GITHUB_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      found: false,
      reason: "missing_token",
      discussionNumber: null,
      discussionUrl: null,
      etag: null,
      comments: [],
    };
  }

  const repo = (env.GITHUB_REPO?.trim() || DEFAULT_GITHUB_REPO).replace(/^\/+|\/+$/g, "");
  if (!VALID_REPO_RE.test(repo)) {
    return {
      ok: false,
      found: false,
      reason: "invalid_repo",
      discussionNumber: null,
      discussionUrl: null,
      etag: null,
      comments: [],
    };
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? GITHUB_GRAPHQL_TIMEOUT_MS;
  const candidates = buildSearchCandidates(input);
  const primaryTerm = candidates[0] ?? input.contentSlug;

  const firstAttempt = await runDiscussionSearch(repo, primaryTerm, token, fetchImpl, timeoutMs);
  if (!firstAttempt.ok) {
    return {
      ok: false,
      found: false,
      reason: firstAttempt.reason,
      discussionNumber: null,
      discussionUrl: null,
      etag: null,
      comments: [],
    };
  }

  let matched = pickMatchingDiscussion(firstAttempt.nodes, candidates);
  let lastEtag = firstAttempt.etag;

  if (!matched && candidates.length > 1) {
    const fallbackTerm = candidates.find(
      (c) => normalizeDiscussionTerm(c) !== normalizeDiscussionTerm(primaryTerm),
    );
    if (fallbackTerm) {
      const secondAttempt = await runDiscussionSearch(
        repo,
        fallbackTerm,
        token,
        fetchImpl,
        timeoutMs,
      );
      if (!secondAttempt.ok) {
        return {
          ok: false,
          found: false,
          reason: secondAttempt.reason,
          discussionNumber: null,
          discussionUrl: null,
          etag: null,
          comments: [],
        };
      }
      matched = pickMatchingDiscussion(secondAttempt.nodes, candidates);
      lastEtag = secondAttempt.etag ?? lastEtag;
    }
  }

  if (!matched) {
    return {
      ok: true,
      found: false,
      discussionNumber: null,
      discussionUrl: null,
      etag: lastEtag,
      comments: [],
    };
  }

  const discussionNumber = typeof matched.number === "number" ? matched.number : null;
  const discussionUrl = typeof matched.url === "string" ? sanitizeSafeUrl(matched.url) : null;
  const commentNodes = Array.isArray(matched.comments?.nodes) ? matched.comments.nodes : [];
  const comments: UnifiedComment[] = [];

  for (const rawComment of commentNodes) {
    if (!rawComment || typeof rawComment !== "object") continue;
    const base = normalizeReplyNode(rawComment, discussionUrl);
    if (!base) continue;

    const rawReplies = Array.isArray(rawComment.replies?.nodes) ? rawComment.replies.nodes : [];
    const replies: UnifiedCommentReply[] = [];
    for (const rawReply of rawReplies) {
      if (!rawReply || typeof rawReply !== "object") continue;
      const reply = normalizeReplyNode(rawReply, base.viaUrl ?? discussionUrl);
      if (reply) {
        replies.push(reply);
      }
    }

    comments.push({
      ...base,
      replies,
    });
  }

  return {
    ok: true,
    found: true,
    discussionNumber,
    discussionUrl,
    etag: lastEtag,
    comments,
  };
}
