import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CURSOR_PALETTE } from "../../lib/presence/protocol";
import { getPresenceClient, type PeerState, type PresenceSnapshot } from "./ws-client";

const CURSORS_HIDDEN_STORAGE_KEY = "blog:cursors:hidden";

const SERVER_SNAPSHOT: PresenceSnapshot = {
  status: "idle",
  self: null,
  peers: [],
  onlineCount: 0,
  currentRoute: "/",
  currentSection: "home",
  connectionCount: 0,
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

function readHiddenPreference(): boolean {
  if (typeof localStorage === "undefined") {
    return false;
  }
  try {
    return localStorage.getItem(CURSORS_HIDDEN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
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

function CursorGlyph({ styleIndex, color }: { styleIndex: number; color: string }) {
  const variant = ((styleIndex % 8) + 8) % 8;

  switch (variant) {
    case 1:
      // Pixel stepped arrow
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M2 2h3v3h3v3h3v3H8v3H5v-3H2V2z"
            fill={color}
            stroke="var(--bg-canvas, #000000)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 2:
      // Sharp prism triangle
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <polygon
            points="2,2 16,7 9,10 6,16"
            fill={color}
            stroke="var(--bg-canvas, #000000)"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 3:
      // Crosshair reticle
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="5" stroke={color} strokeWidth="1.6" />
          <circle cx="9" cy="9" r="1.6" fill={color} />
          <path d="M9 1v3M9 14v3M1 9h3M14 9h3" stroke={color} strokeWidth="1.4" />
        </svg>
      );
    case 4:
      // Diamond shard
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <polygon
            points="9,2 15,9 9,16 3,9"
            fill={color}
            stroke="var(--bg-canvas, #000000)"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 5:
      // Chevron pointer
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M3 2l12 6-5.5 1.8L7.5 15 3 2z"
            fill={color}
            stroke="var(--bg-canvas, #000000)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 6:
      // Fountain nib
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M3 3l11 4-4 2.5L7.5 14 3 3z"
            fill={color}
            stroke="var(--bg-canvas, #000000)"
            strokeWidth="1.2"
          />
          <circle cx="8" cy="8" r="1.1" fill="var(--bg-canvas, #000000)" />
        </svg>
      );
    case 7:
      // Orbit ring
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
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
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M2.5 2L14.5 9.2L8.8 10.6L6.2 15.8L2.5 2Z"
            fill={color}
            stroke="var(--bg-canvas, #000000)"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function CursorLayer() {
  const client = getPresenceClient();
  const snapshot = useSyncExternalStore(subscribePresence, getClientSnapshot, getServerSnapshot);

  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [hiddenByUser, setHiddenByUser] = useState<boolean>(false);

  const tracksRef = useRef<Map<string, LerpTrack>>(new Map());
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const boundsRef = useRef<ContentBounds | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);

  const suppressed = hiddenByUser || reducedMotion;

  useEffect(() => {
    client.start();
  }, [client]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    setTheme(readThemeMode());
    setReducedMotion(readReducedMotion());
    setHiddenByUser(readHiddenPreference());
    boundsRef.current = getMainContentBounds();

    const observer = new MutationObserver(() => {
      setTheme(readThemeMode());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const onMediaChange = () => setReducedMotion(readReducedMotion());
    media?.addEventListener("change", onMediaChange);

    const onStorage = (event: StorageEvent) => {
      if (event.key === CURSORS_HIDDEN_STORAGE_KEY) {
        setHiddenByUser(readHiddenPreference());
      }
    };
    window.addEventListener("storage", onStorage);

    const invalidateBounds = () => {
      boundsRef.current = getMainContentBounds();
    };
    window.addEventListener("resize", invalidateBounds, { passive: true });
    document.addEventListener("astro:page-load", invalidateBounds);

    return () => {
      observer.disconnect();
      media?.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("resize", invalidateBounds);
      document.removeEventListener("astro:page-load", invalidateBounds);
    };
  }, []);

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

      const bounds = getMainContentBounds();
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
    for (const peer of snapshot.peers) {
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

    if (snapshot.peers.length > 0) {
      scheduleAnimation();
    }

    const unsubscribeMove = client.onPeerMove((sid, x, y) => {
      if (suppressed) {
        return;
      }
      const existing = tracksRef.current.get(sid);
      if (existing) {
        existing.targetX = x;
        existing.targetY = y;
      } else {
        tracksRef.current.set(sid, {
          currentX: x,
          currentY: y,
          targetX: x,
          targetY: y,
        });
      }
      scheduleAnimation();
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
  }, [client, suppressed, snapshot.peers]);

  const visiblePeers: PeerState[] = suppressed ? [] : snapshot.peers;

  return (
    <div
      data-cursor-layer="true"
      data-ws-status={snapshot.status}
      data-self-sid={snapshot.self?.sid ?? ""}
      data-online-count={String(snapshot.onlineCount)}
      data-current-route={snapshot.currentRoute}
      data-current-section={snapshot.currentSection}
      data-ws-opens={String(snapshot.connectionCount)}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
    >
      {visiblePeers.map((peer) => {
        const swatch = CURSOR_PALETTE[peer.color % CURSOR_PALETTE.length] ?? CURSOR_PALETTE[0];
        const accentColor = theme === "light" ? swatch.light : swatch.dark;
        const pillStyle =
          theme === "light"
            ? {
                backgroundColor: "rgba(255, 255, 255, 0.92)",
                borderColor: "rgba(9, 9, 11, 0.14)",
                color: "#09090b",
                boxShadow: "0 6px 18px -8px rgba(9, 9, 11, 0.18)",
              }
            : {
                backgroundColor: "rgba(5, 5, 7, 0.88)",
                borderColor: "rgba(255, 255, 255, 0.16)",
                color: "#f7f7f8",
                boxShadow:
                  "0 10px 24px -10px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.18)",
              };

        return (
          <div
            key={peer.sid}
            data-cursor-peer={peer.sid}
            data-peer-route={peer.route}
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
                <span className="opacity-55">{peer.section}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
