import {
  clampNormalizedCoord,
  inferSectionFromRoute,
  sanitizeRoute,
  sanitizeSection,
  type CursorPrefInput,
  type PresencePeer,
  type ServerFrame,
} from "../../lib/presence/protocol";

export type PresenceConnectionStatus = "idle" | "connecting" | "connected" | "degraded";

export interface PeerState extends PresencePeer {
  lastUpdatedAt: number;
}

export interface PresenceSnapshot {
  status: PresenceConnectionStatus;
  self: PresencePeer | null;
  peers: PeerState[];
  onlineCount: number;
  currentRoute: string;
  currentSection: string;
  connectionCount: number;
}

export const MOVE_THROTTLE_MS = 66;
export const IDLE_CUTOFF_MS = 3_000;
export const ROUTE_DEBOUNCE_MS = 250;
export const HEARTBEAT_INTERVAL_MS = 25_000;
export const RECONNECT_BASE_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;

const SINGLETON_KEY = Symbol.for("jsonlee.blog.presence.wsClient");

export function normalizePointerPosition(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
  mainRect?: { left: number; width: number } | null,
): { x: number; y: number } {
  const x =
    mainRect && mainRect.width > 0
      ? clampNormalizedCoord((clientX - mainRect.left) / mainRect.width)
      : clampNormalizedCoord(clientX / Math.max(viewportWidth, 1));
  const y = clampNormalizedCoord(clientY / Math.max(viewportHeight, 1));
  return { x, y };
}

export function computeReconnectDelayMs(attempt: number, randomValue = Math.random()): number {
  const capped = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** Math.max(0, attempt));
  const jitterFactor = 0.8 + Math.min(1, Math.max(0, randomValue)) * 0.4;
  return Math.round(capped * jitterFactor);
}

function detectOsHint(): string {
  if (typeof navigator === "undefined") {
    return "Web";
  }
  const ua = navigator.userAgent || "";
  if (/iphone|ipad|ipod/i.test(ua)) {
    return "iOS";
  }
  if (/android/i.test(ua)) {
    return "Android";
  }
  if (/mac os x|macintosh/i.test(ua)) {
    return "Mac";
  }
  if (/windows/i.test(ua)) {
    return "Win";
  }
  if (/linux/i.test(ua)) {
    return "Linux";
  }
  return "Web";
}

function readCurrentLocationContext(): { route: string; section: string } {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { route: "/", section: "home" };
  }
  const route = sanitizeRoute(window.location.pathname);
  const sectionEl = document.querySelector<HTMLElement>("[data-cursor-section]");
  const rawSection = sectionEl?.dataset.cursorSection;
  const section = rawSection ? sanitizeSection(rawSection, route) : inferSectionFromRoute(route);
  return { route, section };
}

function buildWebSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/presence/ws`;
}

export class PresenceWsClient {
  private ws: WebSocket | null = null;
  private status: PresenceConnectionStatus = "idle";
  private self: PresencePeer | null = null;
  private readonly peersMap = new Map<string, PeerState>();
  private onlineCount = 0;
  private currentRoute = "/";
  private currentSection = "home";
  private connectionCount = 0;

  private listenersBound = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private moveTimer: number | null = null;
  private routeTimer: number | null = null;

  private lastMoveSentAt = 0;
  private lastPointerMoveAt = 0;
  private pendingClientPoint: { clientX: number; clientY: number } | null = null;
  private cachedMainRect: { left: number; width: number } | null = null;
  private lastSentRoute: string | null = null;
  private lastSentSection: string | null = null;

  private readonly subscribers = new Set<() => void>();
  private readonly moveListeners = new Set<(sid: string, x: number, y: number) => void>();
  private cachedSnapshot: PresenceSnapshot | null = null;

  subscribe(listener: () => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  onPeerMove(listener: (sid: string, x: number, y: number) => void): () => void {
    this.moveListeners.add(listener);
    return () => {
      this.moveListeners.delete(listener);
    };
  }

  getSnapshot(): PresenceSnapshot {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = {
        status: this.status,
        self: this.self,
        peers: [...this.peersMap.values()],
        onlineCount: this.onlineCount,
        currentRoute: this.currentRoute,
        currentSection: this.currentSection,
        connectionCount: this.connectionCount,
      };
    }
    return this.cachedSnapshot;
  }

  start(): void {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const ctx = readCurrentLocationContext();
    this.currentRoute = ctx.route;
    this.currentSection = ctx.section;

    this.bindGlobalListeners();
    this.ensureConnected();
  }

  sendPref(pref: CursorPrefInput): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      this.ws.send(JSON.stringify({ t: "pref", ...pref }));
    } catch {
      // Silent degradation when socket cannot send.
    }
  }

  private invalidateAndNotify(): void {
    this.cachedSnapshot = null;
    for (const listener of this.subscribers) {
      listener();
    }
  }

  private bindGlobalListeners(): void {
    if (this.listenersBound) {
      return;
    }
    this.listenersBound = true;

    window.addEventListener(
      "pointermove",
      (event) => {
        this.handlePointerMove(event.clientX, event.clientY);
      },
      { passive: true },
    );

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        this.cancelPendingMove();
      }
    });

    window.addEventListener(
      "resize",
      () => {
        this.cachedMainRect = null;
      },
      { passive: true },
    );

    document.addEventListener("astro:page-load", () => {
      this.cachedMainRect = null;
      this.handlePageLoad();
    });
  }

  private ensureConnected(): void {
    if (typeof window === "undefined") {
      return;
    }
    if (typeof WebSocket === "undefined") {
      if (this.status !== "degraded") {
        this.status = "degraded";
        this.invalidateAndNotify();
      }
      return;
    }

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(buildWebSocketUrl());
    } catch {
      this.status = "degraded";
      this.invalidateAndNotify();
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;
    this.connectionCount += 1;
    this.status = "connecting";
    this.invalidateAndNotify();

    socket.addEventListener("open", () => {
      if (this.ws !== socket) {
        return;
      }
      this.reconnectAttempt = 0;
      const ctx = readCurrentLocationContext();
      this.currentRoute = ctx.route;
      this.currentSection = ctx.section;
      this.lastSentRoute = ctx.route;
      this.lastSentSection = ctx.section;

      try {
        socket.send(
          JSON.stringify({
            t: "hello",
            route: ctx.route,
            section: ctx.section,
            os: detectOsHint(),
          }),
        );
      } catch {
        // Handled by close listener.
      }

      this.startHeartbeat(socket);
    });

    socket.addEventListener("message", (event) => {
      if (this.ws !== socket || typeof event.data !== "string") {
        return;
      }
      if (event.data === "pong") {
        return;
      }
      this.handleServerMessage(event.data);
    });

    socket.addEventListener("close", () => {
      if (this.ws !== socket) {
        return;
      }
      this.stopHeartbeat();
      this.cancelPendingMove();
      this.ws = null;
      this.self = null;
      this.peersMap.clear();
      this.onlineCount = 0;
      this.status = "degraded";
      this.invalidateAndNotify();
      this.scheduleReconnect();
    });

    socket.addEventListener("error", () => {
      // Errors stay completely silent; close event handles state transition and backoff.
    });
  }

  private startHeartbeat(socket: WebSocket): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws === socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send("ping");
        } catch {
          // Ignore send errors on closing socket.
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (typeof window === "undefined" || this.reconnectTimer !== null) {
      return;
    }
    const delay = computeReconnectDelayMs(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureConnected();
    }, delay);
  }

  private handleServerMessage(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return;
    }

    const frame = parsed as Partial<ServerFrame> & Record<string, unknown>;
    const now = Date.now();

    switch (frame.t) {
      case "welcome": {
        if (
          !frame.self ||
          typeof frame.self.sid !== "string" ||
          !Array.isArray(frame.peers) ||
          typeof frame.onlineCount !== "number"
        ) {
          return;
        }
        this.status = "connected";
        this.self = frame.self;
        this.onlineCount = frame.onlineCount;
        this.peersMap.clear();
        for (const peer of frame.peers) {
          if (peer && typeof peer.sid === "string" && peer.sid !== frame.self.sid) {
            this.peersMap.set(peer.sid, { ...peer, lastUpdatedAt: now });
          }
        }
        this.invalidateAndNotify();
        return;
      }

      case "join":
      case "update": {
        if (!frame.peer || typeof frame.peer.sid !== "string") {
          return;
        }
        if (this.self && frame.peer.sid === this.self.sid) {
          this.self = frame.peer;
          this.invalidateAndNotify();
          return;
        }
        const isNew = !this.peersMap.has(frame.peer.sid);
        this.peersMap.set(frame.peer.sid, { ...frame.peer, lastUpdatedAt: now });
        if (frame.t === "join" && isNew) {
          this.onlineCount = Math.max(
            this.peersMap.size + (this.self ? 1 : 0),
            this.onlineCount + 1,
          );
        }
        this.invalidateAndNotify();
        return;
      }

      case "leave": {
        if (typeof frame.sid !== "string") {
          return;
        }
        if (this.self && frame.sid === this.self.sid) {
          return;
        }
        const removed = this.peersMap.delete(frame.sid);
        const nextCount = Math.max(this.peersMap.size + (this.self ? 1 : 0), this.onlineCount - 1);
        const countChanged = nextCount !== this.onlineCount;
        this.onlineCount = nextCount;
        if (removed || countChanged) {
          this.invalidateAndNotify();
        }
        return;
      }

      case "move": {
        if (
          typeof frame.sid !== "string" ||
          typeof frame.x !== "number" ||
          !Number.isFinite(frame.x) ||
          typeof frame.y !== "number" ||
          !Number.isFinite(frame.y)
        ) {
          return;
        }
        const peer = this.peersMap.get(frame.sid);
        if (!peer) {
          return;
        }
        peer.x = frame.x;
        peer.y = frame.y;
        peer.lastUpdatedAt = now;
        for (const listener of this.moveListeners) {
          listener(frame.sid, frame.x, frame.y);
        }
      }
    }
  }

  private readMainRect(): { left: number; width: number } | null {
    if (this.cachedMainRect) {
      return this.cachedMainRect;
    }
    const mainEl = document.getElementById("main-content");
    if (!mainEl) {
      return null;
    }
    const rect = mainEl.getBoundingClientRect();
    if (rect.width > 0) {
      this.cachedMainRect = { left: rect.left, width: rect.width };
      return this.cachedMainRect;
    }
    return null;
  }

  private handlePointerMove(clientX: number, clientY: number): void {
    if (document.visibilityState === "hidden") {
      this.cancelPendingMove();
      return;
    }

    const now = Date.now();
    this.lastPointerMoveAt = now;
    this.pendingClientPoint = { clientX, clientY };

    const elapsed = now - this.lastMoveSentAt;
    if (elapsed >= MOVE_THROTTLE_MS) {
      this.flushPendingMove();
      return;
    }

    if (this.moveTimer === null) {
      this.moveTimer = window.setTimeout(() => {
        this.moveTimer = null;
        this.flushPendingMove();
      }, MOVE_THROTTLE_MS - elapsed);
    }
  }

  private flushPendingMove(): void {
    if (!this.pendingClientPoint) {
      return;
    }
    const now = Date.now();
    if (
      document.visibilityState === "hidden" ||
      now - this.lastPointerMoveAt > IDLE_CUTOFF_MS ||
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN
    ) {
      this.pendingClientPoint = null;
      return;
    }

    const { clientX, clientY } = this.pendingClientPoint;
    this.pendingClientPoint = null;
    const { x, y } = normalizePointerPosition(
      clientX,
      clientY,
      window.innerWidth,
      window.innerHeight,
      this.readMainRect(),
    );
    this.lastMoveSentAt = now;

    try {
      this.ws.send(JSON.stringify({ t: "move", x, y }));
    } catch {
      // Ignore send failure; close listener manages reconnect.
    }
  }

  private cancelPendingMove(): void {
    this.pendingClientPoint = null;
    if (this.moveTimer !== null) {
      window.clearTimeout(this.moveTimer);
      this.moveTimer = null;
    }
  }

  private handlePageLoad(): void {
    const ctx = readCurrentLocationContext();
    this.currentRoute = ctx.route;
    this.currentSection = ctx.section;
    this.invalidateAndNotify();

    if (this.routeTimer !== null) {
      window.clearTimeout(this.routeTimer);
      this.routeTimer = null;
    }

    if (ctx.route === this.lastSentRoute && ctx.section === this.lastSentSection) {
      return;
    }

    this.routeTimer = window.setTimeout(() => {
      this.routeTimer = null;
      this.sendRouteUpdate(this.currentRoute, this.currentSection);
    }, ROUTE_DEBOUNCE_MS);
  }

  private sendRouteUpdate(route: string, section: string): void {
    if (route === this.lastSentRoute && section === this.lastSentSection) {
      return;
    }
    this.lastSentRoute = route;
    this.lastSentSection = section;

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    try {
      this.ws.send(JSON.stringify({ t: "route", route, section }));
    } catch {
      // Ignore send errors; close event triggers silent reconnect.
    }
  }
}

export function getPresenceClient(): PresenceWsClient {
  const globalObj = globalThis as typeof globalThis & {
    [SINGLETON_KEY]?: PresenceWsClient;
  };
  if (!globalObj[SINGLETON_KEY]) {
    globalObj[SINGLETON_KEY] = new PresenceWsClient();
  }
  return globalObj[SINGLETON_KEY];
}
