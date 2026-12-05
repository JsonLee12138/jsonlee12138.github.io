import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import type { MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import { dispatchReplayBoot } from "../../lib/boot";
import {
  DEFAULT_DESKTOP_PATTERN,
  applyDesktopPattern,
  dispatchDesktopCommand,
  readDesktopPattern,
  subscribeDesktopState,
  type DesktopPattern,
  type DesktopStateDetail,
  type FinderViewMode,
} from "../../lib/desktop-events";
import type { DesktopWindowId } from "../../lib/desktop-wm";
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  readDocumentTheme,
  type ThemeMode,
} from "../../lib/theme";

export type MacMenuId = "apple" | "file" | "edit" | "view" | "special";

const MENU_ORDER: readonly MacMenuId[] = ["apple", "file", "edit", "view", "special"] as const;

export interface MacMenuBarNavLinks {
  home: string;
  products: string;
  weekly: string;
  essays: string;
  rss: string;
  siteUrl: string;
  currentPageUrl: string;
}

export interface MacMenuBarInteractiveProps {
  messages: Partial<Record<MessageKey, string>>;
  desktopMode: boolean;
  links: MacMenuBarNavLinks;
  initialPattern?: DesktopPattern;
}

function JsonOsAppleMark() {
  return (
    <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="1.5"
        width="12"
        height="13"
        rx="1.5"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <rect x="4" y="3.5" width="8" height="5.5" stroke="currentColor" strokeWidth="1.15" />
      <rect x="5.75" y="5" width="1.2" height="1.4" fill="currentColor" />
      <rect x="9.05" y="5" width="1.2" height="1.4" fill="currentColor" />
      <path
        d="M6.2 7.4c.6.6 3 .6 3.6 0"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path
        d="M4.5 11.5h4.2M10.2 11.5h1.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="square"
      />
    </svg>
  );
}

function MenuCheck({ checked }: { checked: boolean }) {
  return (
    <span
      className="inline-block w-3.5 shrink-0 font-mono text-[11px] font-bold"
      aria-hidden="true"
    >
      {checked ? "✓" : ""}
    </span>
  );
}

export function MacMenuBarInteractive({
  messages,
  desktopMode,
  links,
  initialPattern = DEFAULT_DESKTOP_PATTERN,
}: MacMenuBarInteractiveProps) {
  const t = useMemo(() => createIslandTranslator(messages), [messages]);
  const [openMenu, setOpenMenu] = useState<MacMenuId | null>(null);
  const [focusedId, setFocusedId] = useState<DesktopWindowId | null>(desktopMode ? "card" : null);
  const [finderView, setFinderView] = useState<FinderViewMode>("icons");
  const [pattern, setPattern] = useState<DesktopPattern>(initialPattern);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Partial<Record<MacMenuId, HTMLButtonElement | null>>>({});
  const openMenuRef = useRef<MacMenuId | null>(null);
  openMenuRef.current = openMenu;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2100);
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    const prev = openMenuRef.current;
    setOpenMenu(null);
    if (restoreFocus && prev) {
      triggerRefs.current[prev]?.focus();
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const syncDocumentAttrs = () => {
      setTheme(readDocumentTheme(document));
      setPattern(readDesktopPattern(document));
    };
    syncDocumentAttrs();

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined" && document.documentElement) {
      observer = new MutationObserver(syncDocumentAttrs);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "data-desktop-pattern"],
      });
    }

    const handleOutsidePointerDown = (event: Event) => {
      if (!openMenuRef.current) {
        return;
      }
      const target = event.target as Node | null;
      if (rootRef.current && target && rootRef.current.contains(target)) {
        return;
      }
      setOpenMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!openMenuRef.current) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      }
    };

    const handleBeforeSwap = () => {
      setOpenMenu(null);
      setToastMessage(null);
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };

    const unsubscribeDesktopState = subscribeDesktopState((detail: DesktopStateDetail) => {
      setFocusedId(detail.focusedId);
      setFinderView(detail.finderView);
      setPattern(detail.pattern);
    });

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("astro:before-swap", handleBeforeSwap);

    return () => {
      observer?.disconnect();
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("astro:before-swap", handleBeforeSwap);
      unsubscribeDesktopState();
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [closeMenu]);

  const copyText = useCallback(
    (value: string, successToast: string) => {
      const trimmed = value.trim();
      if (!trimmed) {
        showToast(t("common.os.menu.copyFailedToast"));
        return;
      }

      const fallbackCopy = () => {
        if (typeof document === "undefined" || !document.body) {
          showToast(t("common.os.menu.copyFailedToast"));
          return;
        }
        const textarea = document.createElement("textarea");
        textarea.value = trimmed;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "-9999px";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        if (typeof textarea.select === "function") {
          textarea.select();
        }
        try {
          const legacyCopy = Reflect.get(document, "execCommand") as
            | ((commandId: string) => boolean)
            | undefined;
          const ok = typeof legacyCopy === "function" ? legacyCopy.call(document, "copy") : false;
          showToast(ok ? successToast : t("common.os.menu.copyFailedToast"));
        } catch {
          showToast(t("common.os.menu.copyFailedToast"));
        }
        document.body.removeChild(textarea);
      };

      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        navigator.clipboard
          .writeText(trimmed)
          .then(() => showToast(successToast))
          .catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    },
    [showToast, t],
  );

  const handleSelectPattern = (nextPattern: DesktopPattern) => {
    if (typeof document !== "undefined") {
      applyDesktopPattern(document, nextPattern);
    }
    setPattern(nextPattern);
    dispatchDesktopCommand({ type: "set-pattern", pattern: nextPattern });
    closeMenu();
  };

  const handleSelectTheme = (nextTheme: ThemeMode) => {
    if (typeof document !== "undefined") {
      applyThemeToDocument(document, nextTheme);
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // ignore storage errors
    }
    setTheme(nextTheme);
    closeMenu();
  };

  const handleTriggerKeyDown = (
    menuId: MacMenuId,
    event: ReactKeyboardEvent<HTMLButtonElement>,
  ) => {
    const idx = MENU_ORDER.indexOf(menuId);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const next = MENU_ORDER[(idx + 1) % MENU_ORDER.length]!;
      triggerRefs.current[next]?.focus();
      if (openMenu) {
        setOpenMenu(next);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prev = MENU_ORDER[(idx - 1 + MENU_ORDER.length) % MENU_ORDER.length]!;
      triggerRefs.current[prev]?.focus();
      if (openMenu) {
        setOpenMenu(prev);
      }
    } else if (event.key === "ArrowDown" && !openMenu) {
      event.preventDefault();
      setOpenMenu(menuId);
    }
  };

  const menuButtonClass = (menuId: MacMenuId, extra = "") => {
    const isActive = openMenu === menuId;
    return [
      "inline-flex h-[24px] md:h-[22px] items-center gap-1.5 rounded-[1px] px-2 font-grotesk text-[12px] leading-none transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-editorial",
      isActive
        ? "bg-plat-selection-bg text-plat-selection-fg"
        : "text-ink hover:bg-plat-selection-bg hover:text-plat-selection-fg",
      extra,
    ]
      .filter(Boolean)
      .join(" ");
  };

  const resolveCurrentPageUrl = () => {
    if (typeof window !== "undefined" && window.location?.href) {
      return window.location.href;
    }
    return links.currentPageUrl;
  };

  const rssAbsoluteUrl = `${links.siteUrl.replace(/\/$/, "")}${links.rss}`;

  return (
    <div
      ref={rootRef}
      data-mac-menubar-interactive="true"
      data-open-menu={openMenu ?? ""}
      role="menubar"
      aria-label={t("common.os.menuBarLabel")}
      className="relative flex min-w-0 items-center gap-0.5"
    >
      {/* Apple / JsonOS Menu */}
      <div className="relative">
        <button
          ref={(el) => {
            triggerRefs.current.apple = el;
          }}
          type="button"
          role="menuitem"
          data-mac-menu-trigger="apple"
          aria-label={t("common.os.menu.appleLabel")}
          aria-haspopup="menu"
          aria-expanded={openMenu === "apple"}
          onClick={() => setOpenMenu((prev) => (prev === "apple" ? null : "apple"))}
          onPointerEnter={() => {
            if (openMenu && openMenu !== "apple") {
              setOpenMenu("apple");
            }
          }}
          onKeyDown={(e) => handleTriggerKeyDown("apple", e)}
          className={menuButtonClass("apple", "font-semibold tracking-[-0.015em]")}
        >
          <JsonOsAppleMark />
          <span>{t("common.os.systemName")}</span>
        </button>

        {openMenu === "apple" ? (
          <div
            role="menu"
            data-mac-menu-dropdown="apple"
            className="mac-dropdown absolute left-0 top-[calc(100%+3px)] z-50"
          >
            {desktopMode ? (
              <button
                type="button"
                role="menuitem"
                data-mac-menu-action="about"
                className="mac-dropdown-item"
                onClick={() => {
                  dispatchDesktopCommand({ type: "show-about" });
                  closeMenu();
                }}
              >
                <span>{t("common.os.menu.aboutJsonOs")}</span>
              </button>
            ) : (
              <a
                href={links.home}
                role="menuitem"
                data-mac-menu-action="about"
                className="mac-dropdown-item no-underline"
                onClick={() => closeMenu()}
              >
                <span>{t("common.os.menu.aboutJsonOs")}</span>
              </a>
            )}
            <div className="mac-dropdown-separator" role="separator" />
            <button
              type="button"
              role="menuitem"
              data-mac-menu-action="replay-boot"
              className="mac-dropdown-item"
              onClick={() => {
                const trigger = triggerRefs.current.apple ?? null;
                closeMenu();
                dispatchReplayBoot(trigger);
              }}
            >
              <span>{t("common.os.menu.replayBoot")}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* File Menu */}
      <div className="relative hidden md:block">
        <button
          ref={(el) => {
            triggerRefs.current.file = el;
          }}
          type="button"
          role="menuitem"
          data-mac-menu-trigger="file"
          aria-haspopup="menu"
          aria-expanded={openMenu === "file"}
          onClick={() => setOpenMenu((prev) => (prev === "file" ? null : "file"))}
          onPointerEnter={() => {
            if (openMenu && openMenu !== "file") {
              setOpenMenu("file");
            }
          }}
          onKeyDown={(e) => handleTriggerKeyDown("file", e)}
          className={menuButtonClass("file", "font-medium")}
        >
          {t("common.os.menu.file")}
        </button>

        {openMenu === "file" ? (
          <div
            role="menu"
            data-mac-menu-dropdown="file"
            className="mac-dropdown absolute left-0 top-[calc(100%+3px)] z-50"
          >
            {desktopMode ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="open-card"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "open-window", windowId: "card" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.openCard")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="open-finder"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "open-window", windowId: "finder" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.openFinder")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="open-products"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "open-window", windowId: "products" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.openProducts")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="open-weekly"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "open-window", windowId: "weekly" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.openWeekly")}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="open-essays"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "open-window", windowId: "essays" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.openEssays")}</span>
                </button>
                <div className="mac-dropdown-separator" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="close-window"
                  disabled={!focusedId}
                  className="mac-dropdown-item disabled:opacity-45 disabled:cursor-not-allowed"
                  onClick={() => {
                    if (focusedId) {
                      dispatchDesktopCommand({ type: "close-window", windowId: focusedId });
                    }
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.closeWindow")}</span>
                </button>
              </>
            ) : (
              <>
                <a
                  href={links.home}
                  role="menuitem"
                  data-mac-menu-action="back-to-desktop"
                  className="mac-dropdown-item no-underline"
                  onClick={() => closeMenu()}
                >
                  <span>{t("common.os.menu.backToDesktop")}</span>
                </a>
                <div className="mac-dropdown-separator" role="separator" />
                <a
                  href={links.products}
                  role="menuitem"
                  className="mac-dropdown-item no-underline"
                  onClick={() => closeMenu()}
                >
                  <span>{t("common.os.menu.openProducts")}</span>
                </a>
                <a
                  href={links.weekly}
                  role="menuitem"
                  className="mac-dropdown-item no-underline"
                  onClick={() => closeMenu()}
                >
                  <span>{t("common.os.menu.openWeekly")}</span>
                </a>
                <a
                  href={links.essays}
                  role="menuitem"
                  className="mac-dropdown-item no-underline"
                  onClick={() => closeMenu()}
                >
                  <span>{t("common.os.menu.openEssays")}</span>
                </a>
              </>
            )}
          </div>
        ) : null}
      </div>

      {/* Edit Menu */}
      <div className="relative hidden md:block">
        <button
          ref={(el) => {
            triggerRefs.current.edit = el;
          }}
          type="button"
          role="menuitem"
          data-mac-menu-trigger="edit"
          aria-haspopup="menu"
          aria-expanded={openMenu === "edit"}
          onClick={() => setOpenMenu((prev) => (prev === "edit" ? null : "edit"))}
          onPointerEnter={() => {
            if (openMenu && openMenu !== "edit") {
              setOpenMenu("edit");
            }
          }}
          onKeyDown={(e) => handleTriggerKeyDown("edit", e)}
          className={menuButtonClass("edit", "font-medium")}
        >
          {t("common.os.menu.edit")}
        </button>

        {openMenu === "edit" ? (
          <div
            role="menu"
            data-mac-menu-dropdown="edit"
            className="mac-dropdown absolute left-0 top-[calc(100%+3px)] z-50"
          >
            <button
              type="button"
              role="menuitem"
              data-mac-menu-action="copy-site"
              className="mac-dropdown-item"
              onClick={() => {
                copyText(links.siteUrl, t("common.os.menu.copiedSiteToast"));
                closeMenu();
              }}
            >
              <span>{t("common.os.menu.copySiteLink")}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-mac-menu-action="copy-page"
              className="mac-dropdown-item"
              onClick={() => {
                copyText(resolveCurrentPageUrl(), t("common.os.menu.copiedPageToast"));
                closeMenu();
              }}
            >
              <span>{t("common.os.menu.copyPageLink")}</span>
            </button>
            <div className="mac-dropdown-separator" role="separator" />
            <button
              type="button"
              role="menuitem"
              data-mac-menu-action="copy-rss"
              className="mac-dropdown-item"
              onClick={() => {
                copyText(rssAbsoluteUrl, t("common.os.menu.copiedRssToast"));
                closeMenu();
              }}
            >
              <span>{t("common.os.menu.copyRssLink")}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* View Menu */}
      <div className="relative hidden md:block">
        <button
          ref={(el) => {
            triggerRefs.current.view = el;
          }}
          type="button"
          role="menuitem"
          data-mac-menu-trigger="view"
          aria-haspopup="menu"
          aria-expanded={openMenu === "view"}
          onClick={() => setOpenMenu((prev) => (prev === "view" ? null : "view"))}
          onPointerEnter={() => {
            if (openMenu && openMenu !== "view") {
              setOpenMenu("view");
            }
          }}
          onKeyDown={(e) => handleTriggerKeyDown("view", e)}
          className={menuButtonClass("view", "font-medium")}
        >
          {t("common.os.menu.view")}
        </button>

        {openMenu === "view" ? (
          <div
            role="menu"
            data-mac-menu-dropdown="view"
            className="mac-dropdown absolute left-0 top-[calc(100%+3px)] z-50"
          >
            {desktopMode ? (
              <>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={finderView === "icons"}
                  data-mac-menu-action="view-icons"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "set-finder-view", view: "icons" });
                    setFinderView("icons");
                    closeMenu();
                  }}
                >
                  <span className="inline-flex items-center gap-1">
                    <MenuCheck checked={finderView === "icons"} />
                    <span>{t("common.os.menu.viewAsIcons")}</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={finderView === "list"}
                  data-mac-menu-action="view-list"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "set-finder-view", view: "list" });
                    setFinderView("list");
                    closeMenu();
                  }}
                >
                  <span className="inline-flex items-center gap-1">
                    <MenuCheck checked={finderView === "list"} />
                    <span>{t("common.os.menu.viewAsList")}</span>
                  </span>
                </button>
                <div className="mac-dropdown-separator" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="clean-up"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "clean-up" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.cleanUp")}</span>
                </button>
                <div className="mac-dropdown-separator" role="separator" />
              </>
            ) : null}

            <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted select-none">
              {t("common.os.menu.wallpaperHeading")}
            </div>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={pattern === "periwinkle"}
              data-mac-menu-pattern="periwinkle"
              className="mac-dropdown-item"
              onClick={() => handleSelectPattern("periwinkle")}
            >
              <span className="inline-flex items-center gap-1">
                <MenuCheck checked={pattern === "periwinkle"} />
                <span>{t("common.os.wallpaper.periwinkle")}</span>
              </span>
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={pattern === "platinum-linen"}
              data-mac-menu-pattern="platinum-linen"
              className="mac-dropdown-item"
              onClick={() => handleSelectPattern("platinum-linen")}
            >
              <span className="inline-flex items-center gap-1">
                <MenuCheck checked={pattern === "platinum-linen"} />
                <span>{t("common.os.wallpaper.platinumLinen")}</span>
              </span>
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={pattern === "teal-weave"}
              data-mac-menu-pattern="teal-weave"
              className="mac-dropdown-item"
              onClick={() => handleSelectPattern("teal-weave")}
            >
              <span className="inline-flex items-center gap-1">
                <MenuCheck checked={pattern === "teal-weave"} />
                <span>{t("common.os.wallpaper.tealWeave")}</span>
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Special Menu */}
      <div className="relative hidden md:block">
        <button
          ref={(el) => {
            triggerRefs.current.special = el;
          }}
          type="button"
          role="menuitem"
          data-mac-menu-trigger="special"
          aria-haspopup="menu"
          aria-expanded={openMenu === "special"}
          onClick={() => setOpenMenu((prev) => (prev === "special" ? null : "special"))}
          onPointerEnter={() => {
            if (openMenu && openMenu !== "special") {
              setOpenMenu("special");
            }
          }}
          onKeyDown={(e) => handleTriggerKeyDown("special", e)}
          className={menuButtonClass("special", "font-medium")}
        >
          {t("common.os.menu.special")}
        </button>

        {openMenu === "special" ? (
          <div
            role="menu"
            data-mac-menu-dropdown="special"
            className="mac-dropdown absolute left-0 top-[calc(100%+3px)] z-50"
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={theme === "light"}
              data-mac-menu-theme="light"
              className="mac-dropdown-item"
              onClick={() => handleSelectTheme("light")}
            >
              <span className="inline-flex items-center gap-1">
                <MenuCheck checked={theme === "light"} />
                <span>{t("common.os.menu.themePlatinum")}</span>
              </span>
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={theme === "dark"}
              data-mac-menu-theme="dark"
              className="mac-dropdown-item"
              onClick={() => handleSelectTheme("dark")}
            >
              <span className="inline-flex items-center gap-1">
                <MenuCheck checked={theme === "dark"} />
                <span>{t("common.os.menu.themeGraphite")}</span>
              </span>
            </button>
            {desktopMode ? (
              <>
                <div className="mac-dropdown-separator" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  data-mac-menu-action="reset-desktop"
                  className="mac-dropdown-item"
                  onClick={() => {
                    dispatchDesktopCommand({ type: "reset-desktop" });
                    closeMenu();
                  }}
                >
                  <span>{t("common.os.menu.resetDesktop")}</span>
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Portal Platinum Toast for Edit -> Copy commands */}
      {toastMessage && typeof document !== "undefined" && document.body
        ? createPortal(
            <div
              data-mac-menu-toast="true"
              role="status"
              aria-live="polite"
              className="fixed top-[calc(var(--os-menubar-h)+10px)] left-1/2 -translate-x-1/2 z-[60] pointer-events-none"
            >
              <div className="mac-control-strip px-3 py-1.5 text-xs font-medium text-ink">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-phosphor"
                  aria-hidden="true"
                />
                <span>{toastMessage}</span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
