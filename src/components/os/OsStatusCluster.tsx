import { useEffect, useState, useSyncExternalStore } from "react";
import type { MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import { getPresenceClient, type PresenceSnapshot } from "../cursors/ws-client";

export const INITIAL_OS_CLOCK = "--:--";
export const CURSOR_PANEL_TOGGLE_EVENT = "blog:cursors:toggle-panel";

const SERVER_SNAPSHOT: PresenceSnapshot = {
  status: "idle",
  self: null,
  peers: [],
  onlineCount: 0,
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

export interface OsStatusClusterProps {
  messages: Partial<Record<MessageKey, string>>;
}

export function OsStatusCluster({ messages }: OsStatusClusterProps) {
  const t = createIslandTranslator(messages);
  const snapshot = useSyncExternalStore(subscribePresence, getClientSnapshot, getServerSnapshot);
  const [clock, setClock] = useState<string>(INITIAL_OS_CLOCK);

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

  const isLive = snapshot.status === "connected" && snapshot.onlineCount > 0;
  const presenceLabel = isLive
    ? t("cursors.panel.onlineExploring", { count: snapshot.onlineCount })
    : t("common.os.statusReady");

  const handleToggleCursorPanel = () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent(CURSOR_PANEL_TOGGLE_EVENT));
  };

  return (
    <div data-os-status-cluster="true" className="inline-flex items-center gap-2">
      <button
        type="button"
        data-cursor-panel-external-trigger="true"
        data-ws-status={snapshot.status}
        data-online-count={String(snapshot.onlineCount)}
        aria-label={t("cursors.panel.triggerLabel")}
        onClick={handleToggleCursorPanel}
        className="os-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] leading-none text-ink-secondary hover:text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-phosphor"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${isLive ? "bg-phosphor" : "bg-ink-muted/60"}`}
          aria-hidden="true"
        />
        <span className="whitespace-nowrap">{presenceLabel}</span>
      </button>

      <span className="h-3 w-px bg-hairline" aria-hidden="true" />

      <time
        data-os-clock="true"
        aria-live="off"
        className="font-mono text-[11px] tabular-nums tracking-wide text-ink-muted select-none min-w-[2.75rem] text-right"
      >
        {clock}
      </time>
    </div>
  );
}
