import type {
  CommentAuthorType,
  CommentSource,
  GithubDiscussionFetchOptions,
  UnifiedComment,
  UnifiedCommentReply,
} from "../github/discussions";
import { sanitizeSafeUrl } from "../security/sanitize";
import type { BlogEnv } from "./env";
import { getCachedGithubDiscussion } from "./github-cache";

export type { CommentAuthorType, CommentSource, UnifiedComment, UnifiedCommentReply };

export interface CommentsReadMeta {
  total: number;
  d1Count: number;
  githubCount: number;
  discussionUrl: string | null;
  githubDegraded: boolean;
}

export interface CommentsReadResult {
  items: UnifiedComment[];
  meta: CommentsReadMeta;
}

export interface CommentsReadInput {
  slug: string;
  discussionTerm?: string;
}

export interface CommentsReadOptions extends GithubDiscussionFetchOptions {
  ctx?: Pick<ExecutionContext, "waitUntil">;
  nowMs?: () => number;
}

interface ApprovedD1CommentRow {
  id: string;
  parent_id: string | null;
  author_type: CommentAuthorType;
  author_name: string;
  body_sanitized_html: string;
  created_at: string;
  updated_at: string;
  author_avatar_url: string | null;
}

function compareChronological(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string },
): number {
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

function buildD1CommentTree(rows: ApprovedD1CommentRow[]): {
  topLevel: UnifiedComment[];
  totalCount: number;
} {
  const rowById = new Map<string, ApprovedD1CommentRow>();
  for (const row of rows) {
    rowById.set(row.id, row);
  }

  const rootById = new Map<string, UnifiedComment>();
  for (const row of rows) {
    if (row.parent_id !== null) {
      continue;
    }
    rootById.set(row.id, {
      id: row.id,
      source: "d1",
      authorType: row.author_type,
      authorName: row.author_name,
      authorAvatarUrl: sanitizeSafeUrl(row.author_avatar_url),
      authorUrl: null,
      bodyHtml: row.body_sanitized_html,
      viaUrl: null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      replies: [],
    });
  }

  let totalCount = rootById.size;

  for (const row of rows) {
    if (row.parent_id === null) {
      continue;
    }

    // Walk up at most to the approved top-level ancestor (caps reply nesting at 2 layers).
    let ancestorId: string | null = row.parent_id;
    const visited = new Set<string>([row.id]);
    let rootId: string | null = null;

    while (ancestorId) {
      if (visited.has(ancestorId)) {
        break;
      }
      visited.add(ancestorId);

      if (rootById.has(ancestorId)) {
        rootId = ancestorId;
        break;
      }

      const parentRow = rowById.get(ancestorId);
      if (!parentRow) {
        break;
      }
      ancestorId = parentRow.parent_id;
    }

    if (!rootId) {
      continue;
    }

    const root = rootById.get(rootId);
    if (!root) {
      continue;
    }

    root.replies.push({
      id: row.id,
      source: "d1",
      authorType: row.author_type,
      authorName: row.author_name,
      authorAvatarUrl: sanitizeSafeUrl(row.author_avatar_url),
      authorUrl: null,
      bodyHtml: row.body_sanitized_html,
      viaUrl: null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
    totalCount += 1;
  }

  const topLevel = Array.from(rootById.values()).sort(compareChronological);
  for (const item of topLevel) {
    item.replies.sort(compareChronological);
  }

  return { topLevel, totalCount };
}

function countGithubItems(comments: UnifiedComment[]): number {
  let count = 0;
  for (const item of comments) {
    count += 1 + item.replies.length;
  }
  return count;
}

/**
 * Query approved non-deleted D1 comments and cached GitHub Discussions in parallel,
 * fusing both sources into a chronological timeline with at most 2 reply layers.
 */
export async function readUnifiedComments(
  input: CommentsReadInput,
  env: Pick<BlogEnv, "DB" | "GITHUB_TOKEN" | "GITHUB_REPO">,
  options: CommentsReadOptions = {},
): Promise<CommentsReadResult> {
  if (!env.DB) {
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

  const db = env.DB;
  const d1QueryPromise = db
    .prepare(
      `SELECT
         c.id,
         c.parent_id,
         c.author_type,
         c.author_name,
         c.body_sanitized_html,
         c.created_at,
         c.updated_at,
         u.avatar_url AS author_avatar_url
       FROM comments c
       LEFT JOIN users u ON c.user_id = u.id
       WHERE c.content_slug = ?
         AND c.status = 'approved'
         AND c.deleted_at IS NULL
       ORDER BY c.created_at ASC, c.id ASC`,
    )
    .bind(input.slug)
    .all<ApprovedD1CommentRow>()
    .then((res) => res.results ?? []);

  const githubQueryPromise = getCachedGithubDiscussion(
    db,
    {
      contentSlug: input.slug,
      discussionTerm: input.discussionTerm,
    },
    env,
    options,
  );

  const [d1Rows, githubResult] = await Promise.all([d1QueryPromise, githubQueryPromise]);
  const { topLevel: d1TopLevel, totalCount: d1Count } = buildD1CommentTree(d1Rows);

  const githubTopLevel: UnifiedComment[] = githubResult.comments.map((item) => ({
    ...item,
    replies: Array.isArray(item.replies) ? [...item.replies].sort(compareChronological) : [],
  }));
  const githubCount = countGithubItems(githubTopLevel);

  const fused = [...d1TopLevel, ...githubTopLevel].sort(compareChronological);

  return {
    items: fused,
    meta: {
      total: d1Count + githubCount,
      d1Count,
      githubCount,
      discussionUrl: githubResult.discussionUrl,
      githubDegraded: githubResult.githubDegraded,
    },
  };
}
