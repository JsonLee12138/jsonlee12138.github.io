import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { LocaleResourceTree, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import type { TranslateFn } from "../../i18n/types";
import { subscribeDesktopState, type DesktopStateDetail } from "../../lib/desktop-events";
import type { DesktopWindowId } from "../../lib/desktop-wm";
import {
  getDisplayedExplorerCount,
  getPresenceClient,
  type PresenceSnapshot,
} from "../cursors/ws-client";

export const INITIAL_OS_CLOCK = "--:--";
export const CURSOR_PANEL_TOGGLE_EVENT = "blog:cursors:toggle-panel";

const SERVER_SNAPSHOT: PresenceSnapshot = {
  status: "idle",
  self: null,
  peers: [],
  onlineCount: 0,
  ambientCount: 0,
  currentRoute: "/",
  currentSection: "home",
  connectionCount: 0,
  pref: {},
  hidden: false,
  authUser: null,
};

const subscribePresence = (listener: () => void) => getPresenceClient().subscribe(listener);
const getClientSnapshot = () => getPresenceClient().getSnapshot();
const getServerSnapshot = () => SERVER_SNAPSHOT;

export function formatOsClock(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function resolveActiveAppLabel(
  focusedId: DesktopWindowId | null,
  desktopMode: boolean,
  currentSectionLabel: string | undefined,
  t: TranslateFn<LocaleResourceTree>,
): string {
  if (!desktopMode) {
    return currentSectionLabel || t("common.os.appFinder");
  }
  switch (focusedId) {
    case "card":
      return t("common.os.menu.openCard");
    case "finder":
      return t("common.os.menu.openFinder");
    case "products":
      return t("common.os.menu.openProducts");
    case "weekly":
      return t("common.os.menu.openWeekly");
    case "essays":
      return t("common.os.menu.openEssays");
    case "about":
      return t("common.os.menu.aboutJsonOs");
    default:
      return t("common.os.appFinder");
  }
}

export interface OsStatusClusterProps {
  messages: Partial<Record<MessageKey, string>>;
  desktopMode?: boolean;
  currentSectionLabel?: string;
}

export function OsStatusCluster({
  messages,
  desktopMode = false,
  currentSectionLabel,
}: OsStatusClusterProps) {
  const t = useMemo(() => createIslandTranslator(messages), [messages]);
  const snapshot = useSyncExternalStore(subscribePresence, getClientSnapshot, getServerSnapshot);
  const [clock, setClock] = useState<string>(INITIAL_OS_CLOCK);
  const [focusedWindowId, setFocusedWindowId] = useState<DesktopWindowId | null>(
    desktopMode ? "card" : null,
  );

  useEffect(() => {
    let intervalId: number | null = null;
    const syncClock = () => {
      setClock(formatOsClock(new Date()));
    };

    syncClock();

    const now = new Date();
    const msUntilNextMinute = Math.max(250, (60 - now.getSeconds()) * 1000 - now.getMilliseconds());

    const alignTimer = window.setTimeout(() => {
      syncClock();
      intervalId = window.setInterval(syncClock, 60_000);
    }, msUntilNextMinute);

    return () => {
      window.clearTimeout(alignTimer);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  useEffect(() => {
    if (!desktopMode) {
      setFocusedWindowId(null);
      return;
    }
    return subscribeDesktopState((detail: DesktopStateDetail) => {
      setFocusedWindowId(detail.focusedId);
    });
  }, [desktopMode]);

  const displayedOnlineCount = getDisplayedExplorerCount(snapshot);
  const isLive = displayedOnlineCount > 0;
  const presenceLabel = isLive
    ? t("cursors.panel.onlineExploring", { count: displayedOnlineCount })
    : t("common.os.statusReady");
  const activeAppLabel = resolveActiveAppLabel(
    focusedWindowId,
    desktopMode,
    currentSectionLabel,
    t,
  );

  const handleToggleCursorPanel = () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent(CURSOR_PANEL_TOGGLE_EVENT));
  };

  return (
    <div data-os-status-cluster="true" className="inline-flex items-center gap-1.5">
      <button
        type="button"
        data-cursor-panel-external-trigger="true"
        data-ws-status={snapshot.status}
        data-online-count={String(displayedOnlineCount)}
        aria-label={t("cursors.panel.triggerLabel")}
        onClick={handleToggleCursorPanel}
        className="os-pill inline-flex h-[22px] items-center gap-1.5 rounded-[2px] px-2 font-mono text-[11px] leading-none text-ink hover:text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-editorial"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-[1px] ${isLive ? "bg-phosphor" : "bg-ink-muted"}`}
          aria-hidden="true"
        />
        <span className="whitespace-nowrap">{presenceLabel}</span>
      </button>

      <span className="h-3.5 w-px bg-plat-shadow" aria-hidden="true" />

      <time
        data-os-clock="true"
        aria-live="off"
        className="font-mono text-[11px] font-medium tabular-nums tracking-tight text-ink select-none min-w-[2.5rem] text-center"
      >
        {clock}
      </time>

      <span className="h-3.5 w-px bg-plat-shadow" aria-hidden="true" />

      <span
        data-os-active-app={focusedWindowId ?? "finder"}
        aria-label={`${t("common.os.activeAppLabel")}: ${activeAppLabel}`}
        className="inline-flex h-[22px] max-w-[144px] items-center gap-1.5 rounded-[2px] border border-plat-frame bg-plat-recess px-2 font-grotesk text-[11px] font-medium leading-none text-ink shadow-[inset_1px_1px_0_var(--plat-highlight),inset_-1px_-1px_0_var(--plat-shadow)] select-none"
      >
        <span
          className="inline-block h-2 w-2 shrink-0 border border-plat-frame bg-plat-selection-bg"
          aria-hidden="true"
        />
        <span className="truncate">{activeAppLabel}</span>
      </span>
    </div>
  );
}
