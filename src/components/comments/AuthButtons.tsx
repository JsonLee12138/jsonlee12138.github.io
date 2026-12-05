import { useMemo, useState } from "react";
import type { LocaleResourceTree, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import { getPresenceClient } from "../cursors/ws-client";

export interface AuthUserInfo {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  provider: "github" | "google" | null;
}

export interface AuthButtonsProps {
  messages: Partial<Record<MessageKey, string>>;
  user: AuthUserInfo | null;
  returnTo?: string;
  onUserChange?: (nextUser: AuthUserInfo | null) => void;
}

function resolveCurrentReturnTo(explicitReturnTo?: string): string {
  if (explicitReturnTo && explicitReturnTo.startsWith("/") && !explicitReturnTo.startsWith("//")) {
    return explicitReturnTo;
  }
  if (typeof window !== "undefined") {
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
  }
  return "/";
}

function buildAuthHref(provider: "github" | "google", returnTo: string): string {
  const params = new URLSearchParams({ returnTo });
  return `/api/auth/${provider}?${params.toString()}`;
}

export function AuthButtons({ messages, user, returnTo, onUserChange }: AuthButtonsProps) {
  const t = useMemo(() => createIslandTranslator(messages), [messages]);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const resolvedReturnTo = resolveCurrentReturnTo(returnTo);

  const handleSignOut = async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    setSignOutError(null);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
        },
      });
      if (!response.ok) {
        setSignOutError(t("comments.auth.signOutError"));
        return;
      }
      onUserChange?.(null);
      if (typeof window !== "undefined") {
        getPresenceClient().syncAuthState(null);
      }
    } catch {
      setSignOutError(t("comments.auth.signOutError"));
    } finally {
      setSigningOut(false);
    }
  };

  if (user) {
    const providerLabel =
      user.provider === "google"
        ? t("comments.item.authorGoogle")
        : user.provider === "github"
          ? t("comments.item.authorGithub")
          : t("comments.item.authorGuest");

    return (
      <div
        data-auth-state="authenticated"
        className="os-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt=""
              width={28}
              height={28}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-7 w-7 shrink-0 rounded-full border border-hairline bg-elevated object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline bg-elevated font-mono text-xs text-ink"
            >
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="truncate text-xs font-medium text-ink">
              {t("comments.auth.signedInAs", { name: user.displayName })}
            </span>
            <span className="inline-flex items-center rounded-full border border-hairline bg-elevated px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
              {providerLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {signOutError && (
            <span role="alert" className="font-mono text-[11px] text-ink-secondary">
              {signOutError}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            className="os-pill rounded-full px-3 py-1 font-mono text-[11px] text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-phosphor"
          >
            {signingOut ? t("comments.auth.signingOut") : t("comments.auth.signOut")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-auth-state="anonymous"
      className="os-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
    >
      <p className="text-xs text-ink-secondary">{t("comments.auth.signInPrompt")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={buildAuthHref("github", resolvedReturnTo)}
          data-auth-provider="github"
          className="os-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[11px] text-ink hover:text-phosphor focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-phosphor"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8a8.01 8.01 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.54 7.54 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          <span>{t("comments.auth.signInGithub")}</span>
        </a>

        <a
          href={buildAuthHref("google", resolvedReturnTo)}
          data-auth-provider="google"
          className="os-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[11px] text-ink hover:text-phosphor focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-phosphor"
        >
          <svg width="13" height="13" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <path
              d="M16.92 9.2c0-.61-.05-1.2-.16-1.76H9v3.33h4.44a3.8 3.8 0 0 1-1.65 2.49v2.07h2.67c1.56-1.44 2.46-3.56 2.46-6.13Z"
              fill="currentColor"
            />
            <path
              d="M9 17.25c2.23 0 4.1-.74 5.46-2l-2.67-2.07c-.74.5-1.68.79-2.79.79-2.15 0-3.97-1.45-4.62-3.4H1.62v2.13A8.25 8.25 0 0 0 9 17.25Z"
              fill="currentColor"
              opacity="0.82"
            />
            <path
              d="M4.38 10.57A4.97 4.97 0 0 1 4.12 9c0-.54.1-1.07.26-1.57V5.3H1.62A8.25 8.25 0 0 0 .75 9c0 1.33.32 2.59.87 3.7l2.76-2.13Z"
              fill="currentColor"
              opacity="0.65"
            />
            <path
              d="M9 4.03c1.21 0 2.3.42 3.16 1.24l2.37-2.37C13.09 1.56 11.23.75 9 .75A8.25 8.25 0 0 0 1.62 5.3l2.76 2.13c.65-1.95 2.47-3.4 4.62-3.4Z"
              fill="currentColor"
              opacity="0.9"
            />
          </svg>
          <span>{t("comments.auth.signInGoogle")}</span>
        </a>
      </div>
    </div>
  );
}

export type { LocaleResourceTree };
