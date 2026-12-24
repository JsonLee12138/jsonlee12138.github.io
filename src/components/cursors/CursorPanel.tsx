import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { LocaleResourceTree } from "../../i18n";
import type { TranslateFn } from "../../i18n/types";
import {
  CURSOR_PALETTE,
  CURSOR_STYLE_COUNT,
  MAX_NAME_LENGTH,
  getCursorAccentColor,
  sanitizeName,
  type CursorPrefInput,
  type PresenceAuthUser,
  type PresencePeer,
} from "../../lib/presence/protocol";
import {
  extractWeeklyIssue,
  resolveCursorSectionKind,
  type PresenceAuthMetadata,
  type PresenceConnectionStatus,
} from "./ws-client";
import {
  dispatchVisitorProfileUpdated,
  getDefaultBrowserVisitorName,
} from "../../lib/visitor-profile";

export const NAME_BROADCAST_DEBOUNCE_MS = 200;
export const CURSOR_PANEL_TOGGLE_EVENT = "blog:cursors:toggle-panel";

export function CursorGlyph({
  styleIndex,
  color,
  size = 18,
}: {
  styleIndex: number;
  color: string;
  size?: number;
}) {
  const variant =
    ((Math.trunc(styleIndex) % CURSOR_STYLE_COUNT) + CURSOR_STYLE_COUNT) % CURSOR_STYLE_COUNT;

  switch (variant) {
    case 1:
      // Pixel stepped arrow
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M2 2h3v3h3v3h3v3H8v3H5v-3H2V2z"
            fill={color}
            stroke="var(--bg-canvas, #e8e8e4)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 2:
      // Sharp prism triangle
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <polygon
            points="2,2 16,7 9,10 6,16"
            fill={color}
            stroke="var(--bg-canvas, #e8e8e4)"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 3:
      // Crosshair reticle
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="5" stroke={color} strokeWidth="1.6" />
          <circle cx="9" cy="9" r="1.6" fill={color} />
          <path d="M9 1v3M9 14v3M1 9h3M14 9h3" stroke={color} strokeWidth="1.4" />
        </svg>
      );
    case 4:
      // Diamond shard
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <polygon
            points="9,2 15,9 9,16 3,9"
            fill={color}
            stroke="var(--bg-canvas, #e8e8e4)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 5:
      // Chevron pointer
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M3 2l12 6-5.5 1.8L7.5 15 3 2z"
            fill={color}
            stroke="var(--bg-canvas, #e8e8e4)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 6:
      // Fountain nib
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M3 3l11 4-4 2.5L7.5 14 3 3z"
            fill={color}
            stroke="var(--bg-canvas, #e8e8e4)"
            strokeWidth="1.2"
          />
          <circle cx="8" cy="8" r="1.1" fill="var(--bg-canvas, #e8e8e4)" />
        </svg>
      );
    case 7:
      // Orbit ring
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="3.5" fill={color} />
          <ellipse
            cx="9"
            cy="9"
            rx="7"
            ry="3.2"
            transform="rotate(-28 9 9)"
            stroke={color}
            strokeWidth="1.3"
          />
        </svg>
      );
    default:
      // Classic precision arrow
      return (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M2.5 2L14.5 9.2L8.8 10.6L6.2 15.8L2.5 2Z"
            fill={color}
            stroke="var(--bg-canvas, #e8e8e4)"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function getStyleLabel(t: TranslateFn<LocaleResourceTree>, styleIndex: number): string {
  const safe =
    ((Math.trunc(styleIndex) % CURSOR_STYLE_COUNT) + CURSOR_STYLE_COUNT) % CURSOR_STYLE_COUNT;
  switch (safe) {
    case 1:
      return t("cursors.styles.pixel");
    case 2:
      return t("cursors.styles.prism");
    case 3:
      return t("cursors.styles.reticle");
    case 4:
      return t("cursors.styles.diamond");
    case 5:
      return t("cursors.styles.chevron");
    case 6:
      return t("cursors.styles.nib");
    case 7:
      return t("cursors.styles.orbit");
    default:
      return t("cursors.styles.arrow");
  }
}

export function getColorLabel(t: TranslateFn<LocaleResourceTree>, colorId: number): string {
  switch (colorId) {
    case 1:
      return t("cursors.colors.cyan");
    case 2:
      return t("cursors.colors.amber");
    case 3:
      return t("cursors.colors.coral");
    case 4:
      return t("cursors.colors.violet");
    case 5:
      return t("cursors.colors.lime");
    case 6:
      return t("cursors.colors.magenta");
    case 7:
      return t("cursors.colors.cobalt");
    case 8:
      return t("cursors.colors.tangerine");
    case 9:
      return t("cursors.colors.pearl");
    default:
      return t("cursors.colors.phosphor");
  }
}

export function resolveSectionLabel(
  t: TranslateFn<LocaleResourceTree>,
  section?: string,
  route?: string,
): string {
  const kind = resolveCursorSectionKind(section, route);
  switch (kind) {
    case "product-ruum":
      return t("cursors.sections.productRuum");
    case "product-tuulik":
      return t("cursors.sections.productTuulik");
    case "product-lernstoff":
      return t("cursors.sections.productLernstoff");
    case "product-jolio":
      return t("cursors.sections.productJolio");
    case "product-jolio-noel":
      return t("cursors.sections.productJolioNoel");
    case "products":
      return t("cursors.sections.products");
    case "weekly": {
      const issue = extractWeeklyIssue(section, route);
      return issue ? t("cursors.sections.weeklyIssue", { issue }) : t("cursors.sections.weekly");
    }
    case "essays":
      return t("cursors.sections.essays");
    default:
      return t("cursors.sections.home");
  }
}

export interface CursorPanelProps {
  t: TranslateFn<LocaleResourceTree>;
  theme: "dark" | "light";
  status: PresenceConnectionStatus;
  self: PresencePeer | null;
  pref: CursorPrefInput;
  authUser: PresenceAuthUser | null;
  authMeta?: PresenceAuthMetadata | null;
  onlineCount: number;
  hasVisibleAmbient?: boolean;
  currentRoute: string;
  currentSection: string;
  hiddenByUser: boolean;
  reducedMotion: boolean;
  defaultOpen?: boolean;
  onUpdatePref: (next: CursorPrefInput) => void;
  onUpdateAuthName?: (displayName: string) => void;
  onAuthSignOut?: () => void;
  onToggleHidden: (hidden: boolean) => void;
}

const STYLE_INDICES = Array.from({ length: CURSOR_STYLE_COUNT }, (_, idx) => idx);

export function CursorPanel({
  t,
  theme,
  status,
  self,
  pref,
  authUser,
  authMeta = null,
  onlineCount,
  hasVisibleAmbient = false,
  currentRoute,
  currentSection,
  hiddenByUser,
  reducedMotion,
  defaultOpen = false,
  onUpdatePref,
  onUpdateAuthName,
  onAuthSignOut,
  onToggleHidden,
}: CursorPanelProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [browserDefaultName, setBrowserDefaultName] = useState<string>("Guest");
  const [nameFeedback, setNameFeedback] = useState<{
    kind: "saved" | "error";
    text: string;
  } | null>(null);
  const activeStyle = pref.style ?? self?.style ?? 0;
  const activeColor = pref.color ?? self?.color ?? 0;
  const activeName =
    authUser?.displayName ??
    sanitizeName(pref.name) ??
    sanitizeName(self?.name) ??
    browserDefaultName;
  const accentColor = getCursorAccentColor(activeColor, theme);
  const isAuthenticated = Boolean(self?.auth || authUser);
  const currentSectionLabel = resolveSectionLabel(t, currentSection, currentRoute);

  const [draftName, setDraftName] = useState(activeName);
  const [isEditingName, setIsEditingName] = useState(false);

  const panelId = useId();
  const nameInputId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const skipBlurFlushRef = useRef(false);

  useEffect(() => {
    setBrowserDefaultName(getDefaultBrowserVisitorName());
  }, []);

  useEffect(() => {
    if (!isEditingName) {
      setDraftName(activeName);
    }
  }, [activeName, isEditingName]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const onExternalToggle = () => {
      setIsOpen((prev) => !prev);
    };
    window.addEventListener(CURSOR_PANEL_TOGGLE_EVENT, onExternalToggle);
    return () => {
      window.removeEventListener(CURSOR_PANEL_TOGGLE_EVENT, onExternalToggle);
    };
  }, []);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") {
      return;
    }

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (debounceTimerRef.current !== null && typeof window !== "undefined") {
          window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        skipBlurFlushRef.current = true;
        setIsEditingName(false);
        setDraftName(activeName);
        setIsOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as (Node & Partial<Element>) | null;
      if (!target) {
        return;
      }
      const targetElement =
        typeof target.closest === "function"
          ? (target as Element)
          : ((target.parentElement as Element | null) ?? null);
      if (targetElement?.closest("[data-cursor-panel-external-trigger]")) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isOpen, activeName]);

  const saveAuthenticatedDisplayName = async (clean: string) => {
    if (typeof fetch !== "function") {
      return;
    }
    try {
      const response = await fetch("/api/auth/me", {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ displayName: clean }),
      });
      if (!response.ok) {
        setNameFeedback({ kind: "error", text: t("cursors.panel.nameSaveError") });
        return;
      }
      const payload = (await response.json()) as { user?: { displayName?: string } };
      const savedName = sanitizeName(payload?.user?.displayName) ?? clean;
      onUpdateAuthName?.(savedName);
      setNameFeedback({ kind: "saved", text: t("cursors.panel.nameSaved") });
    } catch {
      setNameFeedback({ kind: "error", text: t("cursors.panel.nameSaveError") });
    }
  };

  const flushDraftName = (rawValue: string) => {
    if (debounceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const clean = sanitizeName(rawValue);
    if (clean) {
      setDraftName(clean);
      if (clean !== activeName) {
        onUpdatePref({ name: clean });
        if (authUser) {
          void saveAuthenticatedDisplayName(clean);
        } else {
          dispatchVisitorProfileUpdated(clean);
          setNameFeedback({ kind: "saved", text: t("cursors.panel.nameSaved") });
        }
      }
    } else {
      setDraftName(activeName);
    }
  };

  const handleNameChange = (rawValue: string) => {
    const bounded = [...rawValue].slice(0, MAX_NAME_LENGTH).join("");
    setDraftName(bounded);
    setNameFeedback(null);

    if (debounceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(debounceTimerRef.current);
    }

    const clean = sanitizeName(bounded);
    if (!clean) {
      return;
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      onUpdatePref({ name: clean });
      if (!authUser) {
        dispatchVisitorProfileUpdated(clean);
      }
    }, NAME_BROADCAST_DEBOUNCE_MS);
  };

  const handleNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      flushDraftName(draftName);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (debounceTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      skipBlurFlushRef.current = true;
      setIsEditingName(false);
      setDraftName(activeName);
      setIsOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  const isExploring = onlineCount > 0 && (status === "connected" || hasVisibleAmbient);
  const statusText = isExploring
    ? t("cursors.panel.onlineExploring", { count: onlineCount })
    : t("cursors.panel.offlineStatus");

  const draftLength = [...draftName].length;

  return (
    <div
      ref={containerRef}
      data-cursor-panel="true"
      data-panel-open={isOpen ? "true" : "false"}
      data-theme={theme}
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-2.5"
    >
      {isOpen && (
        <section
          id={panelId}
          role="region"
          aria-label={t("cursors.panel.title")}
          data-focused="true"
          data-cursor-tool-palette="true"
          className="os-panel mac-window w-[min(calc(100vw-2rem),20.5rem)] overflow-hidden text-ink"
        >
          <div className="mac-window-titlebar" data-focused="true">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                triggerRef.current?.focus({ preventScroll: true });
              }}
              aria-label={t("cursors.panel.closeLabel")}
              className="mac-window-box"
            >
              <svg
                className="h-2.5 w-2.5"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="M9 3L3 9M3 3l6 6" />
              </svg>
            </button>
            <span className="mac-window-titlebar-stripes" aria-hidden="true" />
            <div className="mac-window-title flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-[1px] border border-plat-frame/40"
                style={{
                  backgroundColor: isExploring ? accentColor : "var(--text-muted)",
                }}
                aria-hidden="true"
              />
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink truncate">
                {t("cursors.panel.title")}
              </h2>
            </div>
            <span className="mac-window-titlebar-stripes" aria-hidden="true" />
          </div>

          <div className="flex items-center justify-between gap-2 border-b border-plat-shadow bg-plat-face px-3 py-1 font-mono text-[10px] text-ink-secondary shadow-[inset_0_1px_0_var(--plat-highlight)]">
            <span className="shrink-0">{statusText}</span>
            <span className="truncate text-ink-muted">{currentSectionLabel}</span>
          </div>

          <div className="mac-window-body !overflow-visible p-3">
            <div
              data-cursor-preview="true"
              className="mac-inset flex items-center justify-between gap-2 bg-canvas px-2.5 py-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="sr-only">{t("cursors.panel.previewLabel")}</span>
                <CursorGlyph styleIndex={activeStyle} color={accentColor} size={18} />
                <div className="os-pill inline-flex items-center gap-1.5 rounded-[2px] border border-plat-frame bg-plat-face px-2 py-0.5 font-mono text-[11px] leading-tight min-w-0">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-[1px] border border-plat-frame/40"
                    style={{ backgroundColor: accentColor }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-semibold text-ink">{activeName}</span>
                  <span className="truncate text-ink-muted">{currentSectionLabel}</span>
                </div>
              </div>
              {isAuthenticated && (
                <span className="shrink-0 rounded-[2px] border border-plat-shadow bg-surface px-1.5 py-0.5 font-mono text-[10px] text-phosphor">
                  {t("cursors.panel.authBadge")}
                </span>
              )}
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="text-[11px] font-mono text-ink-secondary">
                {t("cursors.panel.styleLabel")}
              </div>
              <div
                className="grid grid-cols-4 gap-1.5"
                role="group"
                aria-label={t("cursors.panel.styleLabel")}
              >
                {STYLE_INDICES.map((styleIdx) => {
                  const selected = activeStyle === styleIdx;
                  const label = getStyleLabel(t, styleIdx);
                  return (
                    <button
                      key={styleIdx}
                      type="button"
                      data-cursor-style-option={styleIdx}
                      aria-label={label}
                      aria-pressed={selected}
                      title={label}
                      onClick={() => onUpdatePref({ style: styleIdx })}
                      className={`mac-btn flex-col gap-1 py-1.5 px-1 text-[10px] font-mono ${
                        selected ? "text-ink font-semibold" : "text-ink-secondary"
                      }`}
                    >
                      <CursorGlyph
                        styleIndex={styleIdx}
                        color={selected ? accentColor : "currentColor"}
                        size={16}
                      />
                      <span className="truncate max-w-full leading-none">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="text-[11px] font-mono text-ink-secondary">
                {t("cursors.panel.colorLabel")}
              </div>
              <div
                className="grid grid-cols-5 gap-1.5"
                role="group"
                aria-label={t("cursors.panel.colorLabel")}
              >
                {CURSOR_PALETTE.map((swatch) => {
                  const selected = activeColor === swatch.id;
                  const swatchColor = theme === "light" ? swatch.light : swatch.dark;
                  const label = getColorLabel(t, swatch.id);
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      data-cursor-color-option={swatch.id}
                      aria-label={label}
                      aria-pressed={selected}
                      title={label}
                      onClick={() => onUpdatePref({ color: swatch.id })}
                      className={`mac-btn h-7 px-0 ${selected ? "ring-1 ring-editorial" : ""}`}
                    >
                      <span
                        className={`h-3.5 w-3.5 rounded-[1px] border ${
                          theme === "light" ? "border-black/20" : "border-white/25"
                        }`}
                        style={{ backgroundColor: swatchColor }}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={nameInputId} className="text-[11px] font-mono text-ink-secondary">
                  {t("cursors.panel.nameLabel")}
                </label>
                <span className="font-mono text-[10px] text-ink-muted">
                  {t("cursors.panel.nameHint", { count: draftLength })}
                </span>
              </div>
              <input
                id={nameInputId}
                type="text"
                data-cursor-name-input="true"
                value={draftName}
                maxLength={MAX_NAME_LENGTH}
                placeholder={t("cursors.panel.namePlaceholder")}
                onFocus={() => {
                  skipBlurFlushRef.current = false;
                  setIsEditingName(true);
                }}
                onChange={(event) => handleNameChange(event.target.value)}
                onBlur={() => {
                  setIsEditingName(false);
                  if (skipBlurFlushRef.current) {
                    skipBlurFlushRef.current = false;
                    return;
                  }
                  flushDraftName(draftName);
                }}
                onKeyDown={handleNameKeyDown}
                className="mac-inset w-full px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-plat-frame focus:outline-none focus-visible:ring-2 focus-visible:ring-editorial"
              />
              {nameFeedback && (
                <p
                  role="status"
                  className={`font-mono text-[10px] ${
                    nameFeedback.kind === "error" ? "text-coral" : "text-phosphor"
                  }`}
                >
                  {nameFeedback.text}
                </p>
              )}
            </div>

            <div className="mt-3 pt-2.5 border-t border-hairline flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-mono text-ink-muted">
                  {t("cursors.panel.accountLabel")}
                </div>
                <div className="text-[11px] font-mono text-ink truncate">
                  {isAuthenticated
                    ? t("cursors.panel.signedInVia")
                    : `${activeName} · ${t("cursors.panel.guestBadge")}`}
                </div>
              </div>
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    if (typeof fetch !== "function") {
                      return;
                    }
                    void fetch("/api/auth/logout", {
                      method: "POST",
                      credentials: "same-origin",
                    }).then((res) => {
                      if (res.ok) {
                        onAuthSignOut?.();
                        dispatchVisitorProfileUpdated("");
                      }
                    });
                  }}
                  className="mac-btn shrink-0 px-2.5 py-1 font-mono text-[10px] text-ink"
                >
                  {t("cursors.panel.signOut")}
                </button>
              ) : (
                authMeta?.providers?.github !== false && (
                  <a
                    href={`/api/auth/github?returnTo=${encodeURIComponent(currentRoute || "/")}`}
                    className="mac-btn shrink-0 px-2.5 py-1 font-mono text-[10px] text-ink no-underline"
                  >
                    {t("cursors.panel.signInGithub")}
                  </a>
                )
              )}
            </div>

            <div className="mt-3 pt-2.5 border-t border-hairline flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink">{t("cursors.panel.hideOthers")}</div>
                <div className="text-[10px] text-ink-muted leading-snug">
                  {t("cursors.panel.hideOthersHint")}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hiddenByUser}
                aria-label={t("cursors.panel.hideOthers")}
                data-cursor-hide-toggle="true"
                onClick={() => onToggleHidden(!hiddenByUser)}
                className={`mac-inset relative inline-flex h-5 w-9 shrink-0 items-center rounded-[2px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-editorial ${
                  hiddenByUser ? "bg-plat-recess" : "bg-canvas"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-[1px] border border-plat-frame transition-transform ${
                    hiddenByUser ? "translate-x-4" : "translate-x-0.5"
                  }`}
                  style={{
                    backgroundColor: hiddenByUser ? accentColor : "var(--plat-face)",
                  }}
                />
              </button>
            </div>

            {reducedMotion && (
              <p className="mt-2 font-mono text-[10px] text-ink-muted">
                {t("cursors.panel.reducedMotionHint")}
              </p>
            )}
          </div>
        </section>
      )}

      <button
        ref={triggerRef}
        type="button"
        data-cursor-panel-trigger="true"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={isOpen ? t("cursors.panel.closeLabel") : t("cursors.panel.triggerLabel")}
        onClick={() => setIsOpen((prev) => !prev)}
        className="mac-control-strip os-pill inline-flex h-10 w-10 md:h-auto md:w-auto items-center justify-center gap-2 rounded-[2px] p-0 md:px-3 md:py-1.5 font-mono text-xs text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-editorial focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        <span
          className="hidden md:inline-block h-2 w-2 shrink-0 rounded-[1px] border border-plat-frame/40"
          style={{
            backgroundColor: isExploring ? accentColor : "var(--text-muted)",
          }}
          aria-hidden="true"
        />
        <CursorGlyph styleIndex={activeStyle} color={accentColor} size={15} />
        <span className="hidden md:inline text-ink-secondary">{statusText}</span>
      </button>
    </div>
  );
}
