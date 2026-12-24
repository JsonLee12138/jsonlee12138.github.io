import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Locale, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import {
  clampNormalizedCoord,
  getCursorAccentColor,
  type PresencePeer,
} from "../../lib/presence/protocol";
import {
  AmbientCursorEngine,
  type AmbientCursorEngineOptions,
  type AmbientCursorState,
} from "./ambient-engine";
import { CursorGlyph, CursorPanel, resolveSectionLabel } from "./CursorPanel";
import {
  getDisplayedExplorerCount,
  getPresenceClient,
  resolveLocaleFromDocument,
  type PeerState,
  type PresenceSnapshot,
} from "./ws-client";

export const DESKTOP_MAX_VISIBLE_PEERS = 8;
export const MOBILE_MAX_VISIBLE_PEERS = 4;
export const AMBIENT_CONNECT_GRACE_MS = 450;
const MOBILE_BREAKPOINT_PX = 768;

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
  authMeta: null,
};

const subscribePresence = (listener: () => void) => getPresenceClient().subscribe(listener);
const getClientSnapshot = () => getPresenceClient().getSnapshot();
const getServerSnapshot = () => SERVER_SNAPSHOT;

export interface ContentBounds {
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

interface RenderedCursorItem {
  sid: string;
  style: number;
  color: number;
  name: string;
  route: string;
  section: string;
  x: number;
  y: number;
  opacity: number;
  isAmbient: boolean;
  fadingOut: boolean;
}

function readThemeMode(): "dark" | "light" {
  if (typeof document === "undefined") {
    return "light";
  }
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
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

function readIsPageHidden(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return document.visibilityState === "hidden";
}

export function getMainContentBounds(): ContentBounds {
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
  const sorted = [...peers].sort((a, b) => {
    const aSame = a.route === currentRoute ? 1 : 0;
    const bSame = b.route === currentRoute ? 1 : 0;
    if (bSame !== aSame) {
      return bSame - aSame;
    }
    if (b.lastUpdatedAt !== a.lastUpdatedAt) {
      return b.lastUpdatedAt - a.lastUpdatedAt;
    }
    return a.sid.localeCompare(b.sid);
  });
  return sorted.slice(0, cap);
}

function getAmbientSignature(cursors: readonly AmbientCursorState[]): string {
  return cursors
    .map(
      (cursor) =>
        `${cursor.sid}:${cursor.style}:${cursor.color}:${cursor.route}:${cursor.section}:${cursor.fadingOut ? 1 : 0}`,
    )
    .join("|");
}

export interface CursorFrameCoordinatorOptions {
  ambientOptions?: AmbientCursorEngineOptions;
  requestFrame: (cb: (time: number) => void) => number;
  cancelFrame: (id: number) => void;
  now?: () => number;
  onTransform: (
    sid: string,
    normX: number,
    normY: number,
    opacity: number,
    bounds: ContentBounds,
  ) => void;
  onAmbientStructureChange: (cursors: AmbientCursorState[]) => void;
}

export interface CursorSyncParams {
  visiblePeers: readonly PeerState[];
  realPeers: readonly PeerState[];
  self: PresencePeer | null;
  route: string;
  isMobile: boolean;
  hiddenOrReduced: boolean;
  pageHidden: boolean;
  ambientEnabled?: boolean;
  bounds: ContentBounds;
}

/**
 * Coordinates peer lerp interpolation, client-side ambient simulation,
 * visibility/reduced-motion suspension, and rAF lifecycle with zero React re-renders per frame.
 */
export class CursorFrameCoordinator {
  private readonly tracks = new Map<string, LerpTrack>();
  private readonly ambientEngine: AmbientCursorEngine;
  private readonly requestFrame: (cb: (time: number) => void) => number;
  private readonly cancelFrame: (id: number) => void;
  private readonly now: () => number;
  private readonly onTransform: CursorFrameCoordinatorOptions["onTransform"];
  private readonly onAmbientStructureChange: (cursors: AmbientCursorState[]) => void;

  private bounds: ContentBounds = { left: 0, width: 1280, height: 720 };
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private suppressed = false;
  private pageHidden = false;
  private lastAmbientSignature = "";
  private readonly boundStep = (frameTime: number) => this.step(frameTime);

  constructor(options: CursorFrameCoordinatorOptions) {
    this.now = options.now ?? (() => performance.now());
    this.ambientEngine = new AmbientCursorEngine({
      now: this.now,
      ...options.ambientOptions,
    });
    this.requestFrame = options.requestFrame;
    this.cancelFrame = options.cancelFrame;
    this.onTransform = options.onTransform;
    this.onAmbientStructureChange = options.onAmbientStructureChange;
  }

  get isAnimationActive(): boolean {
    return this.rafId !== null;
  }

  getTrackCoords(sid: string): { x: number; y: number } | null {
    const track = this.tracks.get(sid);
    return track ? { x: track.currentX, y: track.currentY } : null;
  }

  getCursorRenderState(sid: string): { x: number; y: number; opacity: number } | null {
    const track = this.tracks.get(sid);
    if (track) {
      return { x: track.currentX, y: track.currentY, opacity: 1 };
    }
    const ambient = this.ambientEngine.getCursorBySid(sid);
    if (ambient) {
      return { x: ambient.x, y: ambient.y, opacity: ambient.opacity };
    }
    return null;
  }

  refreshAnchors(route: string, bounds: ContentBounds): void {
    this.bounds = bounds;
    this.ambientEngine.refreshAnchors(route);
  }

  setBounds(bounds: ContentBounds): void {
    this.bounds = bounds;
  }

  setUserPointer(point: { x: number; y: number } | null): void {
    this.ambientEngine.setUserPointer(point);
  }

  onPeerMove(sid: string, x: number, y: number): void {
    if (this.suppressed) {
      return;
    }
    const existing = this.tracks.get(sid);
    if (!existing) {
      return;
    }
    existing.targetX = x;
    existing.targetY = y;
    this.scheduleLoop();
  }

  sync(params: CursorSyncParams): AmbientCursorState[] {
    const wasPageHidden = this.pageHidden;
    this.pageHidden = params.pageHidden;
    this.suppressed = params.hiddenOrReduced || params.pageHidden;
    this.bounds = params.bounds;

    if (params.hiddenOrReduced) {
      this.tracks.clear();
      this.ambientEngine.clear();
      this.stopLoop();
      this.emitAmbientIfChanged([]);
      return [];
    }

    if (params.pageHidden) {
      this.ambientEngine.pause(this.now());
      this.stopLoop();
      this.emitAmbientIfChanged([]);
      return [];
    }

    if (wasPageHidden) {
      this.ambientEngine.resume(this.now());
    }

    const activeSids = new Set<string>();
    for (const peer of params.visiblePeers) {
      activeSids.add(peer.sid);
      const existing = this.tracks.get(peer.sid);
      if (existing) {
        existing.targetX = peer.x;
        existing.targetY = peer.y;
      } else {
        this.tracks.set(peer.sid, {
          currentX: peer.x,
          currentY: peer.y,
          targetX: peer.x,
          targetY: peer.y,
        });
      }
      const track = this.tracks.get(peer.sid);
      if (track) {
        this.onTransform(peer.sid, track.currentX, track.currentY, 1, this.bounds);
      }
    }

    for (const sid of Array.from(this.tracks.keys())) {
      if (!activeSids.has(sid)) {
        this.tracks.delete(sid);
      }
    }

    const ambientEnabled = params.ambientEnabled ?? true;
    const ambientCursors = ambientEnabled
      ? this.ambientEngine.syncContext({
          route: params.route,
          isMobile: params.isMobile,
          suppressed: false,
          realPeers: params.realPeers,
          self: params.self,
        })
      : (this.ambientEngine.clear(), []);

    for (const cursor of ambientCursors) {
      this.onTransform(cursor.sid, cursor.x, cursor.y, cursor.opacity, this.bounds);
    }
    this.emitAmbientIfChanged(ambientCursors);

    if (this.needsPeerLerp() || this.ambientEngine.hasCursors()) {
      this.scheduleLoop();
    } else {
      this.stopLoop();
    }

    return ambientCursors;
  }

  step(frameTime: number): void {
    this.rafId = null;
    if (this.suppressed) {
      return;
    }

    const dt = Math.min(0.064, Math.max(0.001, (frameTime - this.lastFrameTime) / 1000));
    this.lastFrameTime = frameTime;
    const alpha = 1 - Math.exp(-16 * dt);

    let needsNextFrame = false;
    for (const [sid, track] of this.tracks.entries()) {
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
      this.onTransform(sid, track.currentX, track.currentY, 1, this.bounds);
    }

    if (this.ambientEngine.hasCursors()) {
      const nextAmbient = this.ambientEngine.tick(this.now());
      for (const cursor of nextAmbient) {
        this.onTransform(cursor.sid, cursor.x, cursor.y, cursor.opacity, this.bounds);
      }
      this.emitAmbientIfChanged(nextAmbient);
      if (nextAmbient.length > 0) {
        needsNextFrame = true;
      }
    }

    if (needsNextFrame && !this.suppressed) {
      this.rafId = this.requestFrame(this.boundStep);
    }
  }

  destroy(): void {
    this.stopLoop();
    this.tracks.clear();
    this.ambientEngine.clear();
    this.lastAmbientSignature = "";
  }

  private emitAmbientIfChanged(cursors: AmbientCursorState[]): void {
    const nextSignature = getAmbientSignature(cursors);
    if (nextSignature !== this.lastAmbientSignature) {
      this.lastAmbientSignature = nextSignature;
      this.onAmbientStructureChange(cursors);
    }
  }

  private needsPeerLerp(): boolean {
    for (const track of this.tracks.values()) {
      if (
        Math.abs(track.targetX - track.currentX) >= 0.0005 ||
        Math.abs(track.targetY - track.currentY) >= 0.0005
      ) {
        return true;
      }
    }
    return false;
  }

  private scheduleLoop(): void {
    if (this.suppressed || this.rafId !== null) {
      return;
    }
    this.lastFrameTime = this.now();
    this.rafId = this.requestFrame(this.boundStep);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      this.cancelFrame(this.rafId);
      this.rafId = null;
    }
  }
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
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [isPageHidden, setIsPageHidden] = useState<boolean>(false);
  const [clientReady, setClientReady] = useState<boolean>(false);
  const [connectGraceElapsed, setConnectGraceElapsed] = useState<boolean>(false);
  const [ambientCursors, setAmbientCursors] = useState<AmbientCursorState[]>([]);

  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const boundsRef = useRef<ContentBounds | null>(null);
  const coordinatorRef = useRef<CursorFrameCoordinator | null>(null);
  const routeRef = useRef<string>(snapshot.currentRoute);
  routeRef.current = snapshot.currentRoute;

  const hiddenByUser = snapshot.hidden;
  const hiddenOrReduced = hiddenByUser || reducedMotion;
  const suppressed = hiddenOrReduced || isPageHidden;
  const ambientReady =
    snapshot.status === "connected" || snapshot.status === "degraded" || connectGraceElapsed;
  const activeMessages = messagesByLocale?.[locale] ?? messagesByLocale?.en ?? {};
  const t = createIslandTranslator(activeMessages);

  const ensureCoordinator = () => {
    if (!coordinatorRef.current && typeof window !== "undefined") {
      coordinatorRef.current = new CursorFrameCoordinator({
        requestFrame: (cb) => window.requestAnimationFrame(cb),
        cancelFrame: (id) => window.cancelAnimationFrame(id),
        now: () => performance.now(),
        onTransform: (sid, normX, normY, opacity, bounds) => {
          const node = nodeRefs.current.get(sid);
          if (!node) {
            return;
          }
          const px = Math.round((bounds.left + normX * bounds.width) * 10) / 10;
          const py = Math.round(normY * bounds.height * 10) / 10;
          node.style.transform = `translate3d(${px}px, ${py}px, 0)`;
          node.style.opacity = String(opacity);
        },
        onAmbientStructureChange: (next) => {
          setAmbientCursors(next);
        },
      });
    }
    return coordinatorRef.current;
  };

  useEffect(() => {
    client.start();
  }, [client]);

  useEffect(() => {
    return () => {
      coordinatorRef.current?.destroy();
      coordinatorRef.current = null;
    };
  }, []);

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
    setIsPageHidden(readIsPageHidden());
    boundsRef.current = getMainContentBounds();
    setClientReady(true);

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
      const nextBounds = getMainContentBounds();
      boundsRef.current = nextBounds;
      setIsMobile(readIsMobileViewport());
      coordinatorRef.current?.refreshAnchors(routeRef.current, nextBounds);
    };
    const onPageLoad = () => {
      const nextBounds = getMainContentBounds();
      boundsRef.current = nextBounds;
      setLocale(resolveLocaleFromDocument(document, initialLocale));
      coordinatorRef.current?.refreshAnchors(routeRef.current, nextBounds);
    };
    const onVisibility = () => {
      setIsPageHidden(readIsPageHidden());
    };
    const onPointerMove = (event: PointerEvent) => {
      const bounds = boundsRef.current ?? getMainContentBounds();
      boundsRef.current = bounds;
      const normX = clampNormalizedCoord((event.clientX - bounds.left) / Math.max(bounds.width, 1));
      const normY = clampNormalizedCoord(event.clientY / Math.max(bounds.height, 1));
      coordinatorRef.current?.setUserPointer({ x: normX, y: normY });
    };
    const onPointerLeave = () => {
      coordinatorRef.current?.setUserPointer(null);
    };

    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("astro:page-load", onPageLoad);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      observer.disconnect();
      media?.removeEventListener("change", onMediaChange);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("astro:page-load", onPageLoad);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [initialLocale]);

  useEffect(() => {
    if (
      !clientReady ||
      suppressed ||
      snapshot.status === "connected" ||
      snapshot.status === "degraded"
    ) {
      return;
    }
    if (typeof window === "undefined") {
      return;
    }
    const timer = window.setTimeout(() => {
      setConnectGraceElapsed(true);
    }, AMBIENT_CONNECT_GRACE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [clientReady, suppressed, snapshot.status]);

  const visiblePeers: PeerState[] = useMemo(
    () =>
      !clientReady || suppressed
        ? []
        : selectVisiblePeers(snapshot.peers, snapshot.currentRoute, isMobile),
    [clientReady, suppressed, snapshot.peers, snapshot.currentRoute, isMobile],
  );

  useEffect(() => {
    if (!clientReady) {
      return;
    }
    const coordinator = ensureCoordinator();
    if (!coordinator) {
      return;
    }

    const bounds = getMainContentBounds();
    boundsRef.current = bounds;
    coordinator.sync({
      visiblePeers,
      realPeers: snapshot.peers,
      self: snapshot.self,
      route: snapshot.currentRoute,
      isMobile,
      hiddenOrReduced,
      pageHidden: isPageHidden,
      ambientEnabled: ambientReady,
      bounds,
    });

    if (suppressed) {
      return;
    }

    return client.onPeerMove((sid, x, y) => {
      coordinator.onPeerMove(sid, x, y);
    });
  }, [
    client,
    clientReady,
    suppressed,
    hiddenOrReduced,
    isPageHidden,
    ambientReady,
    visiblePeers,
    snapshot.peers,
    snapshot.self,
    snapshot.currentRoute,
    isMobile,
  ]);

  const renderedCursors: RenderedCursorItem[] = useMemo(() => {
    if (!clientReady || suppressed) {
      return [];
    }
    const items: RenderedCursorItem[] = visiblePeers.map((peer) => ({
      sid: peer.sid,
      style: peer.style,
      color: peer.color,
      name: peer.name,
      route: peer.route,
      section: peer.section,
      x: peer.x,
      y: peer.y,
      opacity: 1,
      isAmbient: false,
      fadingOut: false,
    }));
    for (const ambient of ambientCursors) {
      items.push({
        sid: ambient.sid,
        style: ambient.style,
        color: ambient.color,
        name: ambient.name,
        route: ambient.route,
        section: ambient.section,
        x: ambient.x,
        y: ambient.y,
        opacity: ambient.opacity,
        isAmbient: true,
        fadingOut: ambient.fadingOut,
      });
    }
    return items;
  }, [clientReady, suppressed, visiblePeers, ambientCursors]);

  const activeAmbientCount =
    clientReady && !suppressed ? ambientCursors.filter((cursor) => !cursor.fadingOut).length : 0;
  const displayedOnlineCount = getDisplayedExplorerCount({
    status: snapshot.status,
    onlineCount: snapshot.onlineCount,
    ambientCount: activeAmbientCount,
  });

  useEffect(() => {
    client.setAmbientCount(activeAmbientCount);
  }, [client, activeAmbientCount]);

  useEffect(() => {
    return () => {
      client.setAmbientCount(0);
    };
  }, [client]);

  return (
    <>
      <div
        data-cursor-layer="true"
        data-ws-status={snapshot.status}
        data-self-sid={snapshot.self?.sid ?? ""}
        data-online-count={String(displayedOnlineCount)}
        data-current-route={snapshot.currentRoute}
        data-current-section={snapshot.currentSection}
        data-ws-opens={String(snapshot.connectionCount)}
        data-cursors-hidden={hiddenByUser ? "true" : "false"}
        data-cursors-suppressed={suppressed ? "true" : "false"}
        data-cursor-locale={locale}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      >
        {renderedCursors.map((cursor) => {
          const accentColor = getCursorAccentColor(cursor.color, theme);
          const sectionLabel = resolveSectionLabel(t, cursor.section, cursor.route);

          return (
            <div
              key={cursor.sid}
              data-cursor-peer={cursor.sid}
              data-cursor-ambient={cursor.isAmbient ? "true" : undefined}
              data-ambient-fading={cursor.fadingOut ? "true" : undefined}
              data-peer-route={cursor.route}
              data-peer-section={cursor.section}
              ref={(el) => {
                if (el) {
                  nodeRefs.current.set(cursor.sid, el);
                  const bounds = boundsRef.current ?? getMainContentBounds();
                  boundsRef.current = bounds;
                  const live = coordinatorRef.current?.getCursorRenderState(cursor.sid);
                  const normX = live?.x ?? cursor.x;
                  const normY = live?.y ?? cursor.y;
                  const opacity = live?.opacity ?? cursor.opacity;
                  const px = Math.round((bounds.left + normX * bounds.width) * 10) / 10;
                  const py = Math.round(normY * bounds.height * 10) / 10;
                  el.style.transform = `translate3d(${px}px, ${py}px, 0)`;
                  el.style.opacity = String(opacity);
                } else {
                  nodeRefs.current.delete(cursor.sid);
                }
              }}
              className="pointer-events-none fixed left-0 top-0 will-change-transform"
            >
              <div className="relative flex items-start gap-1.5">
                <CursorGlyph styleIndex={cursor.style} color={accentColor} />
                <div className="os-pill mt-3 inline-flex items-center gap-1.5 rounded-[2px] border border-plat-frame bg-plat-face px-2 py-0.5 font-mono text-[11px] leading-tight text-ink shadow-[var(--shadow-card)] whitespace-nowrap">
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-[1px] border border-plat-frame/40"
                    style={{ backgroundColor: accentColor }}
                  />
                  <span className="font-semibold text-ink">{cursor.name}</span>
                  <span className="text-ink-muted">{sectionLabel}</span>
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
        authMeta={snapshot.authMeta ?? null}
        onlineCount={displayedOnlineCount}
        hasVisibleAmbient={activeAmbientCount > 0}
        currentRoute={snapshot.currentRoute}
        currentSection={snapshot.currentSection}
        hiddenByUser={hiddenByUser}
        reducedMotion={reducedMotion}
        onUpdatePref={(next) => client.updatePref(next)}
        onUpdateAuthName={(displayName) => client.updateAuthDisplayName(displayName)}
        onAuthSignOut={() => client.syncAuthState(null)}
        onToggleHidden={(hidden) => client.setHidden(hidden)}
      />
    </>
  );
}
