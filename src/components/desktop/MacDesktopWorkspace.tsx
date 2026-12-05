import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CardScale } from "../../data/business-card";
import type { LocaleResourceTree, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import type { TranslateFn } from "../../i18n/types";
import { dispatchReplayBoot } from "../../lib/boot";
import {
  DEFAULT_DESKTOP_PATTERN,
  DESKTOP_PATTERNS,
  applyDesktopPattern,
  dispatchDesktopState,
  readDesktopPattern,
  subscribeDesktopCommand,
  type DesktopCommandDetail,
  type DesktopPattern,
  type FinderViewMode,
} from "../../lib/desktop-events";
import {
  DEFAULT_DESKTOP_VIEWPORT,
  DESKTOP_WINDOW_IDS,
  cleanUpWindows,
  closeWindow,
  constrainDesktopToViewport,
  createInitialDesktopState,
  focusWindow,
  getOpenWindowIds,
  getShadedWindowIds,
  moveWindow,
  openWindow,
  resetDesktop,
  resizeWindow,
  toggleShade,
  toggleZoom,
  type DesktopViewport,
  type DesktopWindowId,
  type DesktopWmState,
} from "../../lib/desktop-wm";
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  readDocumentTheme,
  toggleTheme,
  type ThemeMode,
} from "../../lib/theme";
import { BusinessCard } from "../card/BusinessCard";
import { MacControlStrip } from "./MacControlStrip";
import { MacDesktopIcons, MacTrashAlertDialog, type DesktopIconId } from "./MacDesktopIcons";
import { MacFinderView, type DesktopCatalogData } from "./MacFinderViews";
import { MacWindowFrame } from "./MacWindowFrame";

const MOBILE_QUERY = "(max-width: 767px)";

const CURSOR_SECTION_BY_WINDOW: Record<DesktopWindowId, string> = {
  card: "card",
  finder: "home",
  products: "products",
  weekly: "weekly",
  essays: "essays",
  about: "home",
};

const CARD_SCALE_TARGET_WIDTH: Record<CardScale, number> = {
  real: 404,
  standard: 490,
  large: 548,
};

function resolveWindowTitle(t: TranslateFn<LocaleResourceTree>, id: DesktopWindowId): string {
  switch (id) {
    case "card":
      return t("home.desktop.windows.card");
    case "finder":
      return t("home.desktop.windows.finder");
    case "products":
      return t("home.desktop.windows.products");
    case "weekly":
      return t("home.desktop.windows.weekly");
    case "essays":
      return t("home.desktop.windows.essays");
    case "about":
      return t("home.desktop.windows.about");
  }
}

export interface MacDesktopWorkspaceProps {
  catalog: DesktopCatalogData;
  homeMessages: Partial<Record<MessageKey, string>>;
  commonMessages: Partial<Record<MessageKey, string>>;
  cardMessages: Partial<Record<MessageKey, string>>;
}

export function MacDesktopWorkspace({
  catalog,
  homeMessages,
  commonMessages,
  cardMessages,
}: MacDesktopWorkspaceProps) {
  const combinedMessages = useMemo(
    () => ({ ...commonMessages, ...homeMessages }),
    [commonMessages, homeMessages],
  );
  const t = useMemo(() => createIslandTranslator(combinedMessages), [combinedMessages]);

  const [isMobile, setIsMobile] = useState(false);
  const [mobileActiveWindow, setMobileActiveWindow] = useState<DesktopWindowId>("card");
  const [wmState, setWmState] = useState<DesktopWmState>(() =>
    createInitialDesktopState(DEFAULT_DESKTOP_VIEWPORT),
  );
  const [finderView, setFinderView] = useState<FinderViewMode>("icons");
  const [pattern, setPattern] = useState<DesktopPattern>(DEFAULT_DESKTOP_PATTERN);
  const [documentTheme, setDocumentTheme] = useState<ThemeMode>("light");
  const [isCardDragging, setIsCardDragging] = useState(false);
  const [selectedIconId, setSelectedIconId] = useState<DesktopIconId | null>(null);
  const [trashDialogOpen, setTrashDialogOpen] = useState(false);
  const [trashTriggerEl, setTrashTriggerEl] = useState<HTMLElement | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<DesktopViewport>(DEFAULT_DESKTOP_VIEWPORT);
  const hasMeasuredInitialViewportRef = useRef(false);

  const measureViewport = useCallback((): DesktopViewport => {
    const el = stageRef.current;
    if (el && typeof el.getBoundingClientRect === "function") {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { width: Math.round(rect.width), height: Math.round(rect.height) };
      }
    }
    if (typeof window !== "undefined") {
      return {
        width: Math.max(320, Math.round(window.innerWidth || DEFAULT_DESKTOP_VIEWPORT.width)),
        height: Math.max(320, Math.round((window.innerHeight || 790) - 30)),
      };
    }
    return DEFAULT_DESKTOP_VIEWPORT;
  }, []);

  // Sync theme, wallpaper pattern, mobile media query, and desktop stage viewport
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return;
    }

    const syncDocumentAttrs = () => {
      setDocumentTheme(readDocumentTheme(document));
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

    const mediaQuery =
      typeof window.matchMedia === "function" ? window.matchMedia(MOBILE_QUERY) : null;
    const syncViewportAndMode = () => {
      const nextIsMobile = mediaQuery
        ? Boolean(mediaQuery.matches)
        : (window.innerWidth || 1280) < 768;
      setIsMobile(nextIsMobile);

      if (!nextIsMobile) {
        const nextVp = measureViewport();
        viewportRef.current = nextVp;
        if (!hasMeasuredInitialViewportRef.current) {
          hasMeasuredInitialViewportRef.current = true;
          setWmState(createInitialDesktopState(nextVp));
        } else {
          setWmState((prev) => constrainDesktopToViewport(prev, nextVp));
        }
      }
    };

    syncViewportAndMode();

    const onMediaChange = () => syncViewportAndMode();
    if (mediaQuery && typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", onMediaChange);
    }
    window.addEventListener("resize", syncViewportAndMode, { passive: true });

    return () => {
      observer?.disconnect();
      if (mediaQuery && typeof mediaQuery.removeEventListener === "function") {
        mediaQuery.removeEventListener("change", onMediaChange);
      }
      window.removeEventListener("resize", syncViewportAndMode);
    };
  }, [measureViewport]);

  // Subscribe to cross-island desktop commands from top menu bar
  useEffect(() => {
    return subscribeDesktopCommand((command: DesktopCommandDetail) => {
      const vp = viewportRef.current;
      switch (command.type) {
        case "open-window":
          setWmState((prev) => openWindow(prev, command.windowId, vp));
          setMobileActiveWindow(command.windowId);
          break;
        case "close-window":
          setWmState((prev) => closeWindow(prev, command.windowId));
          break;
        case "focus-window":
          setWmState((prev) => focusWindow(prev, command.windowId));
          setMobileActiveWindow(command.windowId);
          break;
        case "toggle-shade":
          setWmState((prev) => toggleShade(prev, command.windowId));
          break;
        case "toggle-zoom":
          setWmState((prev) => toggleZoom(prev, command.windowId, vp));
          break;
        case "clean-up":
          setWmState((prev) => cleanUpWindows(prev, vp));
          break;
        case "reset-desktop":
          setWmState(() => resetDesktop(vp));
          setMobileActiveWindow("card");
          setSelectedIconId(null);
          break;
        case "set-finder-view":
          setFinderView(command.view);
          break;
        case "set-pattern":
          if (typeof document !== "undefined") {
            applyDesktopPattern(document, command.pattern);
          }
          setPattern(command.pattern);
          break;
        case "open-trash-egg":
          setTrashTriggerEl(null);
          setTrashDialogOpen(true);
          break;
        case "show-about":
          setWmState((prev) => openWindow(prev, "about", vp));
          setMobileActiveWindow("about");
          break;
      }
    });
  }, []);

  // Broadcast live desktop state to menu bar & status cluster
  useEffect(() => {
    dispatchDesktopState({
      focusedId: isMobile ? mobileActiveWindow : wmState.focusedId,
      openWindowIds: getOpenWindowIds(wmState),
      shadedWindowIds: getShadedWindowIds(wmState),
      finderView,
      pattern,
    });
  }, [wmState, finderView, pattern, isMobile, mobileActiveWindow]);

  const handleOpenWindow = useCallback((id: DesktopWindowId) => {
    setWmState((prev) => openWindow(prev, id, viewportRef.current));
    setMobileActiveWindow(id);
  }, []);

  const handleFocusWindow = useCallback((id: DesktopWindowId) => {
    setWmState((prev) => focusWindow(prev, id));
  }, []);

  const handleCloseWindow = useCallback((id: DesktopWindowId) => {
    setWmState((prev) => closeWindow(prev, id));
  }, []);

  const handleToggleShade = useCallback((id: DesktopWindowId) => {
    setWmState((prev) => toggleShade(prev, id));
  }, []);

  const handleToggleZoom = useCallback((id: DesktopWindowId) => {
    setWmState((prev) => toggleZoom(prev, id, viewportRef.current));
  }, []);

  const handleMoveWindow = useCallback((id: DesktopWindowId, nextX: number, nextY: number) => {
    setWmState((prev) => moveWindow(prev, id, nextX, nextY, viewportRef.current));
  }, []);

  const handleResizeWindow = useCallback(
    (id: DesktopWindowId, nextWidth: number, nextHeight: number) => {
      setWmState((prev) => resizeWindow(prev, id, nextWidth, nextHeight, viewportRef.current));
    },
    [],
  );

  const handleDragStateChange = useCallback((id: DesktopWindowId, dragging: boolean) => {
    if (id === "card") {
      setIsCardDragging(dragging);
    }
  }, []);

  const handleCardScaleChange = useCallback((scale: CardScale) => {
    const targetWidth = CARD_SCALE_TARGET_WIDTH[scale];
    setWmState((prev) =>
      resizeWindow(prev, "card", targetWidth, prev.windows.card.rect.height, viewportRef.current),
    );
  }, []);

  const handleSelectPattern = useCallback((nextPattern: DesktopPattern) => {
    if (typeof document !== "undefined") {
      applyDesktopPattern(document, nextPattern);
    }
    setPattern(nextPattern);
  }, []);

  const handleToggleTheme = useCallback(() => {
    if (typeof document === "undefined") {
      return;
    }
    const next = toggleTheme(readDocumentTheme(document));
    applyThemeToDocument(document, next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    setDocumentTheme(next);
  }, []);

  const handleCleanUp = useCallback(() => {
    setWmState((prev) => cleanUpWindows(prev, viewportRef.current));
  }, []);

  const handleCyclePatternMobile = useCallback(() => {
    const idx = DESKTOP_PATTERNS.indexOf(pattern);
    const next = DESKTOP_PATTERNS[(idx + 1) % DESKTOP_PATTERNS.length] ?? "periwinkle";
    handleSelectPattern(next);
  }, [pattern, handleSelectPattern]);

  const openWindowIds = getOpenWindowIds(wmState);

  const renderWindowContent = (id: DesktopWindowId) => {
    if (id === "card") {
      return (
        <BusinessCard
          messages={cardMessages}
          documentTheme={documentTheme}
          isDragging={isCardDragging}
          showControls={true}
          onScaleChange={handleCardScaleChange}
        />
      );
    }
    return (
      <MacFinderView
        windowId={id}
        catalog={catalog}
        finderView={finderView}
        onChangeFinderView={setFinderView}
        onOpenWindow={handleOpenWindow}
        t={t}
      />
    );
  };

  return (
    <div
      data-mac-desktop-workspace="true"
      aria-label={t("home.desktop.workspaceLabel")}
      className="relative flex min-h-0 w-full flex-1 flex-col"
    >
      {/* Desktop Multi-Window Stage (>= 768px) */}
      {!isMobile ? (
        <div
          ref={stageRef}
          data-desktop-stage="true"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedIconId(null);
            }
          }}
          className="relative hidden md:block min-h-[calc(100dvh-var(--os-menubar-h))] md:min-h-0 w-full flex-1 overflow-hidden"
        >
          <MacDesktopIcons
            t={t}
            selectedId={selectedIconId}
            onSelect={setSelectedIconId}
            onOpenWindow={handleOpenWindow}
            onOpenTrash={(trigger) => {
              setTrashTriggerEl(trigger);
              setTrashDialogOpen(true);
            }}
          />

          {openWindowIds.map((id) => {
            const win = wmState.windows[id];
            const title = resolveWindowTitle(t, id);
            return (
              <MacWindowFrame
                key={id}
                windowState={win}
                isFocused={wmState.focusedId === id}
                title={title}
                cursorSection={CURSOR_SECTION_BY_WINDOW[id]}
                variant={id === "card" ? "translucent-card" : "standard"}
                labels={{
                  close: t("home.desktop.windowControls.close", { title }),
                  shade: t("home.desktop.windowControls.shade", { title }),
                  unshade: t("home.desktop.windowControls.unshade", { title }),
                  zoom: t("home.desktop.windowControls.zoom", { title }),
                  restore: t("home.desktop.windowControls.restore", { title }),
                  resize: t("home.desktop.windowControls.resize", { title }),
                }}
                onFocus={handleFocusWindow}
                onClose={handleCloseWindow}
                onToggleShade={handleToggleShade}
                onToggleZoom={handleToggleZoom}
                onMove={handleMoveWindow}
                onResize={handleResizeWindow}
                onDragStateChange={handleDragStateChange}
              >
                {renderWindowContent(id)}
              </MacWindowFrame>
            );
          })}

          <MacControlStrip
            t={t}
            pattern={pattern}
            theme={documentTheme}
            onSelectPattern={handleSelectPattern}
            onToggleTheme={handleToggleTheme}
            onCleanUp={handleCleanUp}
          />
        </div>
      ) : null}

      {/* Mobile Touch-First Single-Window Workbench (< 768px) */}
      {isMobile ? (
        <div
          data-mobile-desktop="true"
          data-mobile-active-window={mobileActiveWindow}
          className="flex md:hidden w-full max-w-full flex-1 flex-col gap-3 overflow-x-clip px-3 py-3"
        >
          <div
            role="tablist"
            aria-label={t("home.desktop.mobileTabsLabel")}
            className="grid grid-cols-3 gap-1.5"
          >
            {DESKTOP_WINDOW_IDS.map((id) => {
              const active = mobileActiveWindow === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-mobile-tab={id}
                  data-active={active ? "true" : "false"}
                  onClick={() => setMobileActiveWindow(id)}
                  className={`mac-btn w-full truncate px-2 py-1.5 text-[11px] ${
                    active ? "bg-plat-selection-bg text-plat-selection-fg" : ""
                  }`}
                >
                  <span className="truncate">{resolveWindowTitle(t, id)}</span>
                </button>
              );
            })}
          </div>

          <section
            role="tabpanel"
            data-cursor-section={CURSOR_SECTION_BY_WINDOW[mobileActiveWindow]}
            aria-label={resolveWindowTitle(t, mobileActiveWindow)}
            className={
              mobileActiveWindow === "card"
                ? "w-full max-w-full py-1"
                : "mac-window w-full max-w-full"
            }
          >
            {mobileActiveWindow !== "card" ? (
              <div className="mac-window-titlebar" data-focused="true">
                <span className="mac-window-titlebar-stripes" aria-hidden="true" />
                <span className="mac-window-title">
                  {resolveWindowTitle(t, mobileActiveWindow)}
                </span>
                <span className="mac-window-titlebar-stripes" aria-hidden="true" />
              </div>
            ) : null}

            <div
              className={
                mobileActiveWindow === "card"
                  ? "w-full max-w-full"
                  : "mac-window-body max-h-[68dvh]"
              }
            >
              {renderWindowContent(mobileActiveWindow)}
            </div>
          </section>

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-mobile-pattern-btn="true"
                onClick={handleCyclePatternMobile}
                className="mac-btn px-2.5 py-1 font-mono text-[11px]"
              >
                {t("common.os.controlStrip.patternButton")}
              </button>
              <button
                type="button"
                data-mobile-boot-btn="true"
                onClick={(event) => dispatchReplayBoot(event.currentTarget)}
                className="mac-btn px-2.5 py-1 font-mono text-[11px]"
              >
                {t("common.os.controlStrip.bootButton")}
              </button>
            </div>

            <button
              type="button"
              data-mobile-trash-btn="true"
              onClick={(event) => {
                setTrashTriggerEl(event.currentTarget);
                setTrashDialogOpen(true);
              }}
              className="mac-btn px-2.5 py-1 font-mono text-[11px]"
            >
              {t("home.desktop.icons.trash")}
            </button>
          </div>
        </div>
      ) : (
        /* Lightweight pre-hydration mobile fallback shell (zero horizontal overflow & zero duplicate BusinessCard) */
        <div
          data-mobile-ssr-shell="true"
          className="flex md:hidden w-full max-w-full flex-1 flex-col gap-3 overflow-x-clip px-3 py-4"
        >
          <div className="mac-window w-full">
            <div className="mac-window-titlebar" data-focused="true">
              <span className="mac-window-titlebar-stripes" aria-hidden="true" />
              <span className="mac-window-title">{t("home.desktop.windows.finder")}</span>
              <span className="mac-window-titlebar-stripes" aria-hidden="true" />
            </div>
            <div className="mac-window-body p-4 space-y-3">
              <p className="font-grotesk text-sm font-semibold text-ink">{t("home.hero.title")}</p>
              <p className="font-editorial text-sm leading-relaxed text-ink-secondary">
                {t("home.hero.manifesto")}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a href={catalog.paths.products} className="mac-btn no-underline">
                  {t("home.hero.exploreProducts")} →
                </a>
                <a href={catalog.paths.weekly} className="mac-btn no-underline">
                  {t("home.hero.readWeekly")} →
                </a>
                <a href={catalog.paths.essays} className="mac-btn no-underline">
                  {t("home.writing.viewAllEssays")} →
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      <MacTrashAlertDialog
        open={trashDialogOpen}
        t={t}
        triggerElement={trashTriggerEl}
        onClose={() => setTrashDialogOpen(false)}
      />
    </div>
  );
}
