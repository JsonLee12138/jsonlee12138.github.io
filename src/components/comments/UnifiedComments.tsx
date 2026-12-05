import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale, LocaleResourceTree, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import type { TranslateFn } from "../../i18n/types";
import type {
  CommentsReadResult,
  UnifiedComment,
  UnifiedCommentReply,
} from "../../lib/db/comments-read";
import { getPresenceClient } from "../cursors/ws-client";
import { AuthButtons, type AuthUserInfo } from "./AuthButtons";
import { CommentForm } from "./CommentForm";

export const DEFAULT_DISCUSSIONS_URL =
  "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions";

export type CommentSortOrder = "oldest" | "newest";

export interface UnifiedCommentsComposerContext {
  slug: string;
  locale: Locale;
  replyToId: string | null;
  clearReplyTo: () => void;
  refreshComments: () => Promise<void>;
}

export interface UnifiedCommentsProps {
  slug: string;
  locale: Locale;
  messages: Partial<Record<MessageKey, string>>;
  discussionTerm?: string;
  initialData?: CommentsReadResult;
  authSlot?: ReactNode;
  renderAuthBar?: () => ReactNode;
  composerSlot?: ReactNode;
  renderComposer?: (ctx: UnifiedCommentsComposerContext) => ReactNode;
  enableReply?: boolean;
  turnstileSiteKey?: string;
  discussionsHomeUrl?: string;
}

function formatCommentTimestamp(iso: string, locale: Locale): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(parsed));
  } catch {
    return iso;
  }
}

function resolveAuthorInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  return trimmed.slice(0, 1).toUpperCase();
}

function resolveAuthorPlatformLabel(
  t: TranslateFn<LocaleResourceTree>,
  item: UnifiedCommentReply,
): string {
  if (item.source === "github") {
    return t("comments.item.viaGithub");
  }
  if (item.authorType === "github") {
    return t("comments.item.authorGithub");
  }
  if (item.authorType === "google") {
    return t("comments.item.authorGoogle");
  }
  return t("comments.item.authorGuest");
}

function CommentAvatar({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt=""
        width={28}
        height={28}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-7 w-7 shrink-0 rounded-full border border-hairline bg-elevated object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline bg-elevated font-mono text-xs text-ink-secondary"
    >
      {resolveAuthorInitial(name)}
    </span>
  );
}

function CommentEntryHeader({
  item,
  locale,
  t,
}: {
  item: UnifiedCommentReply;
  locale: Locale;
  t: TranslateFn<LocaleResourceTree>;
}) {
  const platformLabel = resolveAuthorPlatformLabel(t, item);
  const isGithub = item.source === "github";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <CommentAvatar name={item.authorName} avatarUrl={item.authorAvatarUrl} />

        {item.authorUrl ? (
          <a
            href={item.authorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-sm font-medium text-ink transition-colors hover:text-phosphor"
          >
            {item.authorName}
          </a>
        ) : (
          <span className="truncate text-sm font-medium text-ink">{item.authorName}</span>
        )}

        <span
          data-comment-source={item.source}
          className={
            isGithub
              ? "inline-flex items-center rounded-full border border-strong bg-elevated px-2 py-0.5 font-mono text-[11px] text-ink"
              : "inline-flex items-center rounded-full border border-hairline bg-elevated px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
          }
        >
          {platformLabel}
        </span>
      </div>

      <div className="flex items-center gap-3 font-mono text-[11px] text-ink-muted">
        <time dateTime={item.createdAt}>{formatCommentTimestamp(item.createdAt, locale)}</time>
        {isGithub && item.viaUrl && (
          <a
            href={item.viaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-ink-secondary underline decoration-hairline underline-offset-4 transition-colors hover:text-phosphor hover:decoration-phosphor"
          >
            <span>{t("comments.item.viewSource")}</span>
            <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </div>
  );
}

const COMMENT_PROSE_CLASS =
  "mt-3 text-sm leading-relaxed text-ink-secondary break-words [&_p+p]:mt-2.5 [&_a]:text-ink [&_a]:underline [&_a]:decoration-strong [&_a]:underline-offset-4 hover:[&_a]:decoration-phosphor [&_code]:rounded [&_code]:border [&_code]:border-hairline [&_code]:bg-elevated [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_pre]:my-2.5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-hairline [&_pre]:bg-elevated [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_blockquote]:my-2.5 [&_blockquote]:border-l-2 [&_blockquote]:border-strong [&_blockquote]:pl-3 [&_blockquote]:font-editorial [&_blockquote]:italic [&_blockquote]:text-ink-secondary [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold [&_strong]:text-ink";

function sortTopLevelComments(items: UnifiedComment[], order: CommentSortOrder): UnifiedComment[] {
  if (order === "oldest") {
    return items;
  }
  return [...items].sort((a, b) => {
    const timeA = Date.parse(a.createdAt);
    const timeB = Date.parse(b.createdAt);
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  });
}

export function UnifiedComments({
  slug,
  locale,
  messages,
  initialData,
  authSlot,
  renderAuthBar,
  composerSlot,
  renderComposer,
  enableReply = true,
  turnstileSiteKey,
  discussionsHomeUrl = DEFAULT_DISCUSSIONS_URL,
}: UnifiedCommentsProps) {
  const t = useMemo(() => createIslandTranslator(messages), [messages]);
  const [data, setData] = useState<CommentsReadResult | null>(initialData ?? null);
  const [loading, setLoading] = useState<boolean>(!initialData);
  const [error, setError] = useState<boolean>(false);
  const [sortOrder, setSortOrder] = useState<CommentSortOrder>("oldest");
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUserInfo | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof fetch !== "function") {
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) {
          return;
        }
        const payload = (await response.json()) as {
          authenticated?: boolean;
          user?: AuthUserInfo | null;
        };
        if (controller.signal.aborted) {
          return;
        }
        if (payload.authenticated && payload.user) {
          setAuthUser(payload.user);
          getPresenceClient().syncAuthState({
            userId: payload.user.id,
            displayName: payload.user.displayName,
          });
        } else {
          setAuthUser(null);
        }
      } catch {
        // Gracefully remain in anonymous state when /api/auth/me is unavailable.
      }
    })();
    return () => {
      controller.abort();
    };
  }, []);

  const loadComments = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(false);
    const params = new URLSearchParams({ slug });
    try {
      const res = await fetch(`/api/comments?${params.toString()}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as CommentsReadResult;
      if (!controller.signal.aborted) {
        setData(json);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      if (!controller.signal.aborted) {
        setError(true);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [slug]);

  useEffect(() => {
    if (initialData) {
      abortControllerRef.current?.abort();
      setData(initialData);
      setLoading(false);
      return;
    }
    void loadComments();
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [initialData, loadComments]);

  const sortedItems = useMemo(
    () => (data ? sortTopLevelComments(data.items, sortOrder) : []),
    [data, sortOrder],
  );

  const replyToTarget = useMemo(() => {
    if (!replyToId || !data) {
      return null;
    }
    const found = data.items.find((item) => item.id === replyToId && item.source === "d1");
    return found ? { id: found.id, authorName: found.authorName } : null;
  }, [data, replyToId]);

  const meta = data?.meta ?? {
    total: 0,
    d1Count: 0,
    githubCount: 0,
    discussionUrl: null,
    githubDegraded: false,
  };

  const githubDiscussionLink = meta.discussionUrl ?? discussionsHomeUrl;
  const resolvedAuthBar = renderAuthBar ? (
    renderAuthBar()
  ) : authSlot !== undefined ? (
    authSlot
  ) : (
    <AuthButtons messages={messages} user={authUser} onUserChange={setAuthUser} />
  );
  const resolvedComposer = renderComposer ? (
    renderComposer({
      slug,
      locale,
      replyToId,
      clearReplyTo: () => setReplyToId(null),
      refreshComments: () => loadComments(),
    })
  ) : composerSlot !== undefined ? (
    composerSlot
  ) : (
    <CommentForm
      slug={slug}
      locale={locale}
      messages={messages}
      authUser={authUser}
      replyTo={replyToTarget}
      onClearReply={() => setReplyToId(null)}
      turnstileSiteKey={turnstileSiteKey}
    />
  );

  return (
    <div data-unified-comments="true" data-comment-slug={slug} className="space-y-6">
      {/* Header bar: counts, sort toggle, GitHub link, optional JSO-434 auth bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-mono text-xs font-medium text-ink">
            {t("comments.header.count", { count: meta.total })}
          </span>
          <span className="font-mono text-[11px] text-ink-muted">
            {t("comments.header.sources", {
              d1Count: meta.d1Count,
              githubCount: meta.githubCount,
            })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={t("comments.header.sortLabel")}
            className="inline-flex items-center rounded-full border border-hairline bg-surface p-0.5"
          >
            <button
              type="button"
              onClick={() => setSortOrder("oldest")}
              aria-pressed={sortOrder === "oldest"}
              className={
                sortOrder === "oldest"
                  ? "rounded-full bg-elevated px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition-colors cursor-pointer"
                  : "rounded-full px-2.5 py-1 font-mono text-[11px] text-ink-secondary transition-colors hover:text-ink cursor-pointer"
              }
            >
              {t("comments.header.sortOldest")}
            </button>
            <button
              type="button"
              onClick={() => setSortOrder("newest")}
              aria-pressed={sortOrder === "newest"}
              className={
                sortOrder === "newest"
                  ? "rounded-full bg-elevated px-2.5 py-1 font-mono text-[11px] font-medium text-ink transition-colors cursor-pointer"
                  : "rounded-full px-2.5 py-1 font-mono text-[11px] text-ink-secondary transition-colors hover:text-ink cursor-pointer"
              }
            >
              {t("comments.header.sortNewest")}
            </button>
          </div>

          <a
            href={githubDiscussionLink}
            target="_blank"
            rel="noopener noreferrer"
            className="os-pill inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono text-[11px] text-ink-secondary hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-phosphor"
          >
            <span>{t("comments.header.openDiscussion")}</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      {resolvedAuthBar && <div data-comments-auth-slot="true">{resolvedAuthBar}</div>}

      {/* Degraded GitHub banner */}
      {meta.githubDegraded && (
        <div
          role="status"
          data-comment-degraded="true"
          className="os-panel rounded-xl px-4 py-3 font-mono text-xs text-ink-secondary"
        >
          {t("comments.status.degraded")}
        </div>
      )}

      {/* Composer slot (JSO-434) */}
      {resolvedComposer && <div data-comments-composer-slot="true">{resolvedComposer}</div>}

      {/* Loading state */}
      {loading && (
        <div role="status" aria-live="polite" className="space-y-3">
          <p className="font-mono text-xs text-ink-muted">{t("comments.status.loading")}</p>
          <div className="h-24 motion-safe:animate-pulse rounded-xl border border-hairline bg-surface" />
          <div className="h-20 motion-safe:animate-pulse rounded-xl border border-hairline bg-surface" />
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div
          role="alert"
          className="os-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-4"
        >
          <p className="text-sm text-ink-secondary">{t("comments.status.error")}</p>
          <button
            type="button"
            onClick={() => void loadComments()}
            className="os-pill rounded-full px-3.5 py-1.5 font-mono text-xs text-ink hover:text-phosphor cursor-pointer"
          >
            {t("comments.status.retry")}
          </button>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && sortedItems.length === 0 && (
        <div className="os-panel rounded-xl px-6 py-8 text-center">
          <p className="font-display text-2xl text-ink">{t("comments.empty.title")}</p>
          <p className="mt-1.5 font-editorial text-sm sm:text-base text-ink-secondary">
            {t("comments.empty.description")}
          </p>
        </div>
      )}

      {/* Unified timeline */}
      {!loading && !error && sortedItems.length > 0 && (
        <ol className="space-y-4" role="list">
          {sortedItems.map((item) => (
            <li key={item.id} data-comment-id={item.id} className="os-panel rounded-xl p-4 sm:p-5">
              <CommentEntryHeader item={item} locale={locale} t={t} />

              <div
                className={COMMENT_PROSE_CLASS}
                dangerouslySetInnerHTML={{ __html: item.bodyHtml }}
              />

              {(item.replies.length > 0 || (enableReply && item.source === "d1")) && (
                <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-[11px] text-ink-muted">
                  {item.replies.length > 0 && (
                    <span>{t("comments.item.repliesCount", { count: item.replies.length })}</span>
                  )}
                  {enableReply && item.source === "d1" && (
                    <button
                      type="button"
                      onClick={() => setReplyToId(item.id)}
                      className="text-ink-secondary transition-colors hover:text-phosphor cursor-pointer"
                    >
                      {t("comments.item.replyButton")}
                    </button>
                  )}
                </div>
              )}

              {/* 2nd-layer replies */}
              {item.replies.length > 0 && (
                <ol role="list" className="mt-4 space-y-3 border-l border-hairline pl-4 sm:pl-5">
                  {item.replies.map((reply) => (
                    <li
                      key={reply.id}
                      data-comment-reply-id={reply.id}
                      className="rounded-xl border border-hairline bg-elevated p-3.5"
                    >
                      <CommentEntryHeader item={reply} locale={locale} t={t} />
                      <div
                        className={COMMENT_PROSE_CLASS}
                        dangerouslySetInnerHTML={{ __html: reply.bodyHtml }}
                      />
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
