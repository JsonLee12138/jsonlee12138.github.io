import { useEffect, useId, useMemo, useRef, useState, type SyntheticEvent } from "react";
import type { Locale, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import type { AuthUserInfo } from "./AuthButtons";

const MAX_COMMENT_LENGTH = 2000;
const MAX_AUTHOR_NAME_LENGTH = 40;
const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: "dark" | "light" | "auto";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface CommentSubmitReceipt {
  id: string;
  status: string;
  moderationState: string;
}

export interface CommentReplyTarget {
  id: string;
  authorName: string;
}

export interface CommentFormProps {
  slug: string;
  locale: Locale;
  messages: Partial<Record<MessageKey, string>>;
  authUser: AuthUserInfo | null;
  replyTo: CommentReplyTarget | null;
  onClearReply: () => void;
  onSubmitted?: (receipt: CommentSubmitReceipt) => void;
  turnstileSiteKey?: string;
}

function generateClientIdempotencyKey(): string {
  if (typeof globalThis.crypto !== "undefined") {
    if (typeof globalThis.crypto.randomUUID === "function") {
      return `c_${globalThis.crypto.randomUUID()}`;
    }
    if (typeof globalThis.crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      let hex = "c_";
      for (const byte of bytes) {
        hex += byte.toString(16).padStart(2, "0");
      }
      return hex;
    }
  }
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

function readDocumentTheme(): "dark" | "light" {
  if (typeof document === "undefined") {
    return "light";
  }
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function CommentForm({
  slug,
  locale,
  messages,
  authUser,
  replyTo,
  onClearReply,
  onSubmitted,
  turnstileSiteKey,
}: CommentFormProps) {
  const t = useMemo(() => createIslandTranslator(messages), [messages]);
  const [authorName, setAuthorName] = useState("");
  const [body, setBody] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateClientIdempotencyKey(),
  );

  const nameInputId = useId();
  const bodyInputId = useId();
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const turnstileTokenRef = useRef<string>("");
  const renderedThemeRef = useRef<"dark" | "light" | null>(null);
  const expiredMessageRef = useRef<string>("");
  expiredMessageRef.current = t("comments.turnstile.expired");

  const normalizedSiteKey = turnstileSiteKey?.trim() || "";

  useEffect(() => {
    setIdempotencyKey(generateClientIdempotencyKey());
  }, [slug, replyTo?.id]);

  useEffect(() => {
    if (!normalizedSiteKey || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let cancelled = false;

    const removeWidget = () => {
      if (turnstileWidgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // Ignore stale widget removal errors.
        }
      }
      turnstileWidgetIdRef.current = null;
      renderedThemeRef.current = null;
    };

    const mountWidget = (targetTheme: "dark" | "light" = readDocumentTheme()) => {
      if (cancelled || !window.turnstile || !turnstileContainerRef.current) {
        return;
      }
      if (turnstileWidgetIdRef.current !== null) {
        removeWidget();
      }
      renderedThemeRef.current = targetTheme;
      turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
        sitekey: normalizedSiteKey,
        theme: targetTheme,
        callback: (token: string) => {
          turnstileTokenRef.current = token;
          setTurnstileToken(token);
        },
        "expired-callback": () => {
          turnstileTokenRef.current = "";
          setTurnstileToken("");
          setFeedback({ kind: "error", text: expiredMessageRef.current });
        },
        "error-callback": () => {
          turnstileTokenRef.current = "";
          setTurnstileToken("");
        },
      });
    };

    const handleScriptLoad = () => {
      mountWidget(readDocumentTheme());
    };

    let boundScript: HTMLScriptElement | null = null;
    if (window.turnstile) {
      mountWidget(readDocumentTheme());
    } else {
      let script = document.querySelector<HTMLScriptElement>(
        `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
      );
      if (!script) {
        script = document.createElement("script");
        script.src = TURNSTILE_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      boundScript = script;
      script.addEventListener("load", handleScriptLoad);
    }

    const observer =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            const targetTheme = readDocumentTheme();
            if (targetTheme !== renderedThemeRef.current && !turnstileTokenRef.current) {
              mountWidget(targetTheme);
            }
          })
        : null;

    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      boundScript?.removeEventListener("load", handleScriptLoad);
      removeWidget();
      turnstileTokenRef.current = "";
    };
  }, [normalizedSiteKey]);

  const bodyLength = [...body].length;
  const providerLabel =
    authUser?.provider === "google"
      ? t("comments.item.authorGoogle")
      : authUser?.provider === "github"
        ? t("comments.item.authorGithub")
        : t("comments.item.authorGuest");

  const handleBodyChange = (nextValue: string) => {
    setBody(nextValue);
    setFeedback(null);
    setIdempotencyKey(generateClientIdempotencyKey());
  };

  const resetTurnstileWidget = () => {
    turnstileTokenRef.current = "";
    setTurnstileToken("");
    if (
      typeof window !== "undefined" &&
      window.turnstile &&
      turnstileWidgetIdRef.current !== null
    ) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // Ignore reset failure.
      }
    }
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const trimmedBody = body.trim();
    if (!trimmedBody) {
      setFeedback({ kind: "error", text: t("comments.compose.bodyRequired") });
      return;
    }

    if (normalizedSiteKey && !turnstileToken) {
      setFeedback({ kind: "error", text: t("comments.compose.turnstileFailed") });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          contentSlug: slug,
          locale,
          body: trimmedBody,
          ...(authUser || !authorName.trim() ? {} : { authorName: authorName.trim() }),
          ...(replyTo ? { parentId: replyTo.id } : {}),
          turnstileToken,
        }),
      });

      if (response.status === 202 || response.status === 200) {
        const receipt = (await response.json()) as CommentSubmitReceipt;
        setBody("");
        setFeedback({ kind: "success", text: t("comments.compose.submittedPending") });
        onClearReply();
        setIdempotencyKey(generateClientIdempotencyKey());
        resetTurnstileWidget();
        onSubmitted?.(receipt);
        return;
      }

      if (response.status === 429) {
        const retryHeader = response.headers.get("Retry-After");
        const seconds = retryHeader && /^\d+$/.test(retryHeader) ? retryHeader : "60";
        setFeedback({
          kind: "error",
          text: t("comments.compose.rateLimited", { seconds }),
        });
        return;
      }

      if (response.status === 403) {
        resetTurnstileWidget();
        setFeedback({ kind: "error", text: t("comments.compose.turnstileFailed") });
        return;
      }

      setFeedback({ kind: "error", text: t("comments.compose.submitError") });
    } catch {
      setFeedback({ kind: "error", text: t("comments.compose.submitError") });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      data-comment-form="true"
      data-focused="true"
      className="mac-window"
    >
      <div className="mac-window-titlebar" data-focused="true">
        <span className="mac-window-controls" aria-hidden="true">
          <span className="mac-window-box pointer-events-none cursor-default">
            <span className="block h-1.5 w-1.5 border border-plat-frame/70" />
          </span>
        </span>
        <span className="mac-window-titlebar-stripes" aria-hidden="true" />
        <h3 className="mac-window-title font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink">
          {t("comments.compose.title")}
        </h3>
        <span className="mac-window-titlebar-stripes" aria-hidden="true" />
      </div>

      <div className="flex items-center justify-end border-b border-plat-shadow bg-plat-face px-3.5 py-1.5 shadow-[inset_0_1px_0_var(--plat-highlight)]">
        <span className="truncate font-mono text-[11px] text-ink-secondary">
          {authUser
            ? t("comments.compose.postingAs", {
                name: authUser.displayName,
                provider: providerLabel,
              })
            : t("comments.compose.anonymousHint")}
        </span>
      </div>

      <div className="mac-window-body !overflow-visible space-y-4 p-4 sm:p-5">
        {replyTo && (
          <div
            data-reply-banner="true"
            className="mac-inset flex flex-wrap items-center justify-between gap-2 bg-canvas px-3 py-2"
          >
            <span className="font-mono text-xs text-ink-secondary">
              {t("comments.compose.replyingTo", { author: replyTo.authorName })}
            </span>
            <button
              type="button"
              onClick={onClearReply}
              className="mac-btn px-2 py-0.5 font-mono text-[11px] text-ink"
            >
              {t("comments.compose.cancelReply")}
            </button>
          </div>
        )}

        {!authUser && (
          <div className="space-y-1.5">
            <label htmlFor={nameInputId} className="block font-mono text-[11px] text-ink-secondary">
              {t("comments.compose.nameLabel")}
            </label>
            <input
              id={nameInputId}
              type="text"
              value={authorName}
              maxLength={MAX_AUTHOR_NAME_LENGTH}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder={t("comments.compose.namePlaceholder")}
              className="mac-inset w-full px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-plat-frame focus:outline-none focus-visible:ring-2 focus-visible:ring-editorial"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={bodyInputId} className="block font-mono text-[11px] text-ink-secondary">
              {t("comments.compose.bodyLabel")}
            </label>
            <span className="font-mono text-[11px] text-ink-muted">
              {t("comments.compose.charCount", {
                count: bodyLength,
                max: MAX_COMMENT_LENGTH,
              })}
            </span>
          </div>
          <textarea
            id={bodyInputId}
            rows={4}
            value={body}
            maxLength={MAX_COMMENT_LENGTH}
            onChange={(e) => handleBodyChange(e.target.value)}
            placeholder={t("comments.compose.bodyPlaceholder")}
            className="mac-inset w-full resize-y px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted transition-colors focus:border-plat-frame focus:outline-none focus-visible:ring-2 focus-visible:ring-editorial"
          />
        </div>

        <div className="space-y-2">
          <span className="sr-only">{t("comments.turnstile.label")}</span>
          {normalizedSiteKey ? (
            <div
              ref={turnstileContainerRef}
              data-turnstile-widget="true"
              className="min-h-[65px]"
            />
          ) : (
            <p
              data-turnstile-unconfigured="true"
              className="mac-inset bg-canvas px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-muted"
            >
              {t("comments.turnstile.notConfigured")}
            </p>
          )}
        </div>

        {feedback && (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            data-submit-feedback={feedback.kind}
            className={
              feedback.kind === "success"
                ? "mac-inset border-phosphor bg-canvas px-3 py-2 text-xs text-phosphor"
                : "mac-inset border-plat-frame bg-plat-face px-3 py-2 text-xs text-ink"
            }
          >
            {feedback.text}
          </div>
        )}

        <div className="flex items-center justify-end pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="mac-btn mac-btn-primary px-4 py-1.5 font-mono text-xs font-semibold disabled:opacity-60"
          >
            {submitting ? t("comments.compose.submitting") : t("comments.compose.submit")}
          </button>
        </div>
      </div>
    </form>
  );
}
