import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Locale, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import { getCursorAccentColor } from "../../lib/presence/protocol";
import { CursorGlyph, CursorPanel, resolveSectionLabel } from "./CursorPanel";
import {
  getPresenceClient,
  resolveLocaleFromDocument,
  type PeerState,
  type PresenceSnapshot,
} from "./ws-client";

const DESKTOP_MAX_VISIBLE_PEERS = 8;
const MOBILE_MAX_VISIBLE_PEERS = 4;
const MOBILE_BREAKPOINT_PX = 768;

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

interface ContentBounds {
  left: number;
  width: number;
  height: number;
}

interface LerpTrack {
  currentX: number;
  currentY: number;
  targetX: number;
  targetY: number;
}

function readThemeMode(): "dark" | "light" {
  if (typeof document === "undefined") {
    return "dark";
  }
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function readIsMobileViewport(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return window.innerWidth < MOBILE_BREAKPOINT_PX;
}

function getMainContentBounds(): ContentBounds {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  const mainEl = typeof document !== "undefined" ? document.getElementById("main-content") : null;
  if (!mainEl) {
    return { left: 0, width: Math.max(vw, 1), height: Math.max(vh, 1) };
  }
  const rect = mainEl.getBoundingClientRect();
  return {
    left: rect.left,
    width: Math.max(rect.width, 1),
    height: Math.max(vh, 1),
  };
}

export function selectVisiblePeers(
  peers: readonly PeerState[],
  currentRoute: string,
  isMobile: boolean,
): PeerState[] {
  const cap = isMobile ? MOBILE_MAX_VISIBLE_PEERS : DESKTOP_MAX_VISIBLE_PEERS;
  if (peers.length <= cap) {
    return [...peers];
  }
  return [...peers]
    .sort((a, b) => {
      const aSame = a.route === currentRoute ? 1 : 0;
      const bSame = b.route === currentRoute ? 1 : 0;
      if (bSame !== aSame) {
        return bSame - aSame;
      }
      return b.lastUpdatedAt - a.lastUpdatedAt;
    })
    .slice(0, cap);
}

export interface CursorLayerProps {
  messagesByLocale?: Partial<Record<Locale, Partial<Record<MessageKey, string>>>>;
  initialLocale?: Locale;
}

export function CursorLayer({ messagesByLocale, initialLocale = "en" }: CursorLayerProps) {
  const client = getPresenceClient();
  const snapshot = useSyncExternalStore(subscribePresence, getClientSnapshot, getServerSnapshot);

  const [locale, setLocale] = useState<Locale>(() =>
    resolveLocaleFromDocument(typeof document !== "undefined" ? document : null, initialLocale),
  );
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);

  const tracksRef = useRef<Map<string, LerpTrack>>(new Map());
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const boundsRef = useRef<ContentBounds | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);

  const hiddenByUser = snapshot.hidden;
  const suppressed = hiddenByUser || reducedMotion;
  const activeMessages = messagesByLocale?.[locale] ?? messagesByLocale?.en ?? {};
  const t = createIslandTranslator(activeMessages);

  useEffect(() => {
    client.start();
  }, [client]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const syncDocumentState = () => {
      setTheme(readThemeMode());
      setLocale(resolveLocaleFromDocument(document, initialLocale));
    };

    syncDocumentState();
    setReducedMotion(readReducedMotion());
    setIsMobile(readIsMobileViewport());
    boundsRef.current = getMainContentBounds();

    const observer = new MutationObserver(() => {
      syncDocumentState();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "lang"],
    });

    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const onMediaChange = () => setReducedMotion(readReducedMotion());
    media?.addEventListener("change", onMediaChange);

    const onResize = () => {
      boundsRef.current = getMainContentBounds();
      setIsMobile(readIsMobileViewport());
    };
    const onPageLoad = () => {
      boundsRef.current = getMainContentBounds();
      setLocale(resolveLocaleFromDocument(document, initialLocale));
    };
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("astro:page-load", onPageLoad);

    return () => {
      observer.disconnect();
      media?.removeEventListener("change", onMediaChange);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("astro:page-load", onPageLoad);
    };
  }, [initialLocale]);

  const visiblePeers: PeerState[] = useMemo(
    () => (suppressed ? [] : selectVisiblePeers(snapshot.peers, snapshot.currentRoute, isMobile)),
    [suppressed, snapshot.peers, snapshot.currentRoute, isMobile],
  );

  useEffect(() => {
    if (suppressed) {
      tracksRef.current.clear();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    const scheduleAnimation = () => {
      if (suppressed || document.visibilityState === "hidden") {
        return;
      }
      if (rafIdRef.current !== null) {
        return;
      }
      lastFrameTimeRef.current = performance.now();
      rafIdRef.current = window.requestAnimationFrame(step);
    };

    const applyTransform = (sid: string, normX: number, normY: number, bounds: ContentBounds) => {
      const node = nodeRefs.current.get(sid);
      if (!node) {
        return;
      }
      const px = Math.round((bounds.left + normX * bounds.width) * 10) / 10;
      const py = Math.round(normY * bounds.height * 10) / 10;
      node.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    };

    const step = (now: number) => {
      rafIdRef.current = null;
      if (suppressed || document.visibilityState === "hidden") {
        return;
      }

      const bounds = boundsRef.current ?? getMainContentBounds();
      boundsRef.current = bounds;
      const dt = Math.min(0.064, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;
      const alpha = 1 - Math.exp(-16 * dt);

      let needsNextFrame = false;
      for (const [sid, track] of tracksRef.current.entries()) {
        const dx = track.targetX - track.currentX;
        const dy = track.targetY - track.currentY;
        if (Math.abs(dx) < 0.0005 && Math.abs(dy) < 0.0005) {
          track.currentX = track.targetX;
          track.currentY = track.targetY;
        } else {
          track.currentX += dx * alpha;
          track.currentY += dy * alpha;
          needsNextFrame = true;
        }
        applyTransform(sid, track.currentX, track.currentY, bounds);
      }

      if (needsNextFrame) {
        rafIdRef.current = window.requestAnimationFrame(step);
      }
    };

    const initialBounds = getMainContentBounds();
    boundsRef.current = initialBounds;
    const activeSids = new Set<string>();
    for (const peer of visiblePeers) {
      activeSids.add(peer.sid);
      const existing = tracksRef.current.get(peer.sid);
      if (existing) {
        existing.targetX = peer.x;
        existing.targetY = peer.y;
      } else {
        tracksRef.current.set(peer.sid, {
          currentX: peer.x,
          currentY: peer.y,
          targetX: peer.x,
          targetY: peer.y,
        });
      }
      const track = tracksRef.current.get(peer.sid);
      if (track) {
        applyTransform(peer.sid, track.currentX, track.currentY, initialBounds);
      }
    }

    for (const sid of Array.from(tracksRef.current.keys())) {
      if (!activeSids.has(sid)) {
        tracksRef.current.delete(sid);
      }
    }

    if (visiblePeers.length > 0) {
      scheduleAnimation();
    }

    const unsubscribeMove = client.onPeerMove((sid, x, y) => {
      if (suppressed || !tracksRef.current.has(sid)) {
        return;
      }
      const existing = tracksRef.current.get(sid);
      if (existing) {
        existing.targetX = x;
        existing.targetY = y;
        scheduleAnimation();
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === "hidden" && rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      } else if (
        document.visibilityState === "visible" &&
        !suppressed &&
        tracksRef.current.size > 0
      ) {
        scheduleAnimation();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      unsubscribeMove();
      document.removeEventListener("visibilitychange", onVisibility);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [client, suppressed, visiblePeers]);

  return (
    <>
      <div
        data-cursor-layer="true"
        data-ws-status={snapshot.status}
        data-self-sid={snapshot.self?.sid ?? ""}
        data-online-count={String(snapshot.onlineCount)}
        data-current-route={snapshot.currentRoute}
        data-current-section={snapshot.currentSection}
        data-ws-opens={String(snapshot.connectionCount)}
        data-cursors-hidden={hiddenByUser ? "true" : "false"}
        data-cursor-locale={locale}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      >
        {visiblePeers.map((peer) => {
          const accentColor = getCursorAccentColor(peer.color, theme);
          const sectionLabel = resolveSectionLabel(t, peer.section, peer.route);
          const pillStyle =
            theme === "light"
              ? {
                  backgroundColor: "rgba(255, 255, 255, 0.86)",
                  borderColor: "rgba(9, 9, 11, 0.14)",
                  color: "#09090b",
                  backdropFilter: "blur(10px)",
                  boxShadow:
                    "0 8px 20px -10px rgba(9, 9, 11, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
                }
              : {
                  backgroundColor: "rgba(5, 5, 7, 0.8)",
                  borderColor: "rgba(255, 255, 255, 0.16)",
                  color: "#f7f7f8",
                  backdropFilter: "blur(10px)",
                  boxShadow:
                    "0 10px 24px -10px rgba(0, 0, 0, 0.92), inset 0 1px 0 rgba(255, 255, 255, 0.18)",
                };

          return (
            <div
              key={peer.sid}
              data-cursor-peer={peer.sid}
              data-peer-route={peer.route}
              data-peer-section={peer.section}
              ref={(el) => {
                if (el) {
                  nodeRefs.current.set(peer.sid, el);
                  const track = tracksRef.current.get(peer.sid);
                  const bounds = boundsRef.current ?? getMainContentBounds();
                  boundsRef.current = bounds;
                  const normX = track ? track.currentX : peer.x;
                  const normY = track ? track.currentY : peer.y;
                  const px = Math.round((bounds.left + normX * bounds.width) * 10) / 10;
                  const py = Math.round(normY * bounds.height * 10) / 10;
                  el.style.transform = `translate3d(${px}px, ${py}px, 0)`;
                } else {
                  nodeRefs.current.delete(peer.sid);
                }
              }}
              className="pointer-events-none fixed left-0 top-0 will-change-transform"
            >
              <div className="relative flex items-start gap-1.5">
                <CursorGlyph styleIndex={peer.style} color={accentColor} />
                <div
                  style={pillStyle}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] leading-tight whitespace-nowrap"
                >
                  <span
                    className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: accentColor }}
                  />
                  <span>{peer.name}</span>
                  <span style={{ color: theme === "light" ? "#484b54" : "#a6a8b1" }}>
                    {sectionLabel}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <CursorPanel
        t={t}
        theme={theme}
        status={snapshot.status}
        self={snapshot.self}
        pref={snapshot.pref}
        authUser={snapshot.authUser}
        onlineCount={snapshot.onlineCount}
        currentRoute={snapshot.currentRoute}
        currentSection={snapshot.currentSection}
        hiddenByUser={hiddenByUser}
        reducedMotion={reducedMotion}
        onUpdatePref={(next) => client.updatePref(next)}
        onToggleHidden={(hidden) => client.setHidden(hidden)}
      />
    </>
  );
}
