import type { Locale } from "../../i18n/types";
import { dispatchVisitorProfileUpdated } from "../../lib/visitor-profile";
import {
  clampColorIndex,
  clampNormalizedCoord,
  clampStyleIndex,
  detectOsHintFromUserAgent,
  inferSectionFromRoute,
  sanitizeName,
  sanitizeRoute,
  sanitizeSection,
  type CursorPrefInput,
  type PresenceAuthUser,
  type PresencePeer,
  type ServerFrame,
} from "../../lib/presence/protocol";

export type PresenceConnectionStatus = "idle" | "connecting" | "connected" | "degraded";

export interface PresenceAuthMetadata {
  provider: "github" | "google" | null;
  avatarUrl: string | null;
  providers: {
    github: boolean;
    google: boolean;
  };
  turnstileSiteKey: string;
}

export type CursorSectionKind =
  | "product-ruum"
  | "product-tuulik"
  | "product-lernstoff"
  | "product-jolio"
  | "product-jolio-noel"
  | "products"
  | "weekly"
  | "essays"
  | "home";

export interface PeerState extends PresencePeer {
  lastUpdatedAt: number;
}

export interface PresenceSnapshot {
  status: PresenceConnectionStatus;
  self: PresencePeer | null;
  peers: PeerState[];
  onlineCount: number;
  ambientCount: number;
  currentRoute: string;
  currentSection: string;
  connectionCount: number;
  pref: CursorPrefInput;
  hidden: boolean;
  authUser: PresenceAuthUser | null;
  authMeta?: PresenceAuthMetadata | null;
}

export function getDisplayedExplorerCount(
  snapshot: Pick<PresenceSnapshot, "status" | "onlineCount" | "ambientCount">,
): number {
  const ambient = Math.max(0, Math.trunc(snapshot.ambientCount ?? 0));
  if (snapshot.status === "connected" && snapshot.onlineCount > 0) {
    return snapshot.onlineCount + ambient;
  }
  if (ambient > 0) {
    return 1 + ambient;
  }
  return 0;
}

export const CURSORS_PREF_STORAGE_KEY = "blog:cursors:pref";
export const CURSORS_HIDDEN_STORAGE_KEY = "blog:cursors:hidden";
export const AUTH_ME_ENDPOINT = "/api/auth/me";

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

export function sanitizeCursorPref(raw: unknown): CursorPrefInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const pref: CursorPrefInput = {};
  const style = clampStyleIndex(obj.style);
  const color = clampColorIndex(obj.color);
  const name = sanitizeName(obj.name);
  if (style !== undefined) {
    pref.style = style;
  }
  if (color !== undefined) {
    pref.color = color;
  }
  if (name !== null) {
    pref.name = name;
  }
  return pref;
}

export function readStoredPref(): CursorPrefInput {
  if (typeof localStorage === "undefined") {
    return {};
  }
  try {
    const raw = localStorage.getItem(CURSORS_PREF_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    return sanitizeCursorPref(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writeStoredPref(pref: CursorPrefInput): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    const clean = sanitizeCursorPref(pref);
    if (clean.style === undefined && clean.color === undefined && clean.name === undefined) {
      localStorage.removeItem(CURSORS_PREF_STORAGE_KEY);
      return;
    }
    localStorage.setItem(CURSORS_PREF_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

export function readHiddenPreference(): boolean {
  if (typeof localStorage === "undefined") {
    return false;
  }
  try {
    return localStorage.getItem(CURSORS_HIDDEN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeHiddenPreference(hidden: boolean): void {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    if (hidden) {
      localStorage.setItem(CURSORS_HIDDEN_STORAGE_KEY, "1");
    } else {
      localStorage.removeItem(CURSORS_HIDDEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

export function resolveLocaleFromDocument(
  doc: Pick<Document, "documentElement"> | null | undefined = typeof document !== "undefined"
    ? document
    : null,
  fallback: Locale = "en",
): Locale {
  const lang = doc?.documentElement?.lang?.trim().toLowerCase() ?? "";
  if (!lang) {
    return fallback;
  }
  return lang.startsWith("zh") ? "zh" : "en";
}

function resolveSectionKindFromRoute(route: string): CursorSectionKind {
  const clean = route.trim().toLowerCase().replace(/^\/+/, "");
  const parts = clean.split("/").filter(Boolean);
  const offset = parts[0] === "zh" || parts[0] === "en" ? 1 : 0;
  const first = parts[offset] ?? "";
  const second = parts[offset + 1] ?? "";

  if (first === "products") {
    if (second === "ruum") return "product-ruum";
    if (second === "tuulik") return "product-tuulik";
    if (second === "lernstoff") return "product-lernstoff";
    if (second === "jolio") return "product-jolio";
    if (second === "jolio-noel") return "product-jolio-noel";
    return "products";
  }
  if (first === "weekly") {
    return "weekly";
  }
  if (first === "essays") {
    return "essays";
  }
  return "home";
}

export function resolveCursorSectionKind(section?: string, route?: string): CursorSectionKind {
  const s = (section ?? "").trim().toLowerCase();

  if (s === "product-ruum" || s === "ruum") return "product-ruum";
  if (s === "product-tuulik" || s === "tuulik") return "product-tuulik";
  if (s === "product-lernstoff" || s === "lernstoff") return "product-lernstoff";
  if (s === "product-jolio" || s === "jolio") return "product-jolio";
  if (s === "product-jolio-noel" || s === "jolio-noel") return "product-jolio-noel";
  if (s === "products-gallery" || s === "home-products" || s === "products") {
    return "products";
  }
  if (s.startsWith("product-")) {
    return "products";
  }
  if (s === "weekly" || s.startsWith("weekly-")) {
    return "weekly";
  }
  if (s === "essays" || s.startsWith("essays-") || s.startsWith("essay-")) {
    return "essays";
  }
  if (s === "home-hero" || s === "home-pillars") {
    return "home";
  }

  return resolveSectionKindFromRoute(route ?? "/");
}

const WEEKLY_ROUTE_ISSUE_RE = /^(?:\/(?:en|zh))?\/weekly\/(?:issue-)?0*(\d+)(?:\/|$)/i;
const WEEKLY_SECTION_ISSUE_RE = /^weekly-(?:issue-)?0*(\d+)$/i;

export function extractWeeklyIssue(section?: string, route?: string): string | null {
  const routeMatch = (route ?? "").trim().match(WEEKLY_ROUTE_ISSUE_RE);
  if (routeMatch?.[1]) {
    return routeMatch[1].padStart(2, "0");
  }
  const sectionMatch = (section ?? "").trim().match(WEEKLY_SECTION_ISSUE_RE);
  if (sectionMatch?.[1]) {
    return sectionMatch[1].padStart(2, "0");
  }
  return null;
}

function extractAuthUser(payload: unknown): PresenceAuthUser | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const root = payload as Record<string, unknown>;
  if (root.authenticated === false) {
    return null;
  }

  const candidate =
    root.user && typeof root.user === "object" && !Array.isArray(root.user)
      ? (root.user as Record<string, unknown>)
      : root;

  const rawId =
    typeof candidate.userId === "string"
      ? candidate.userId
      : typeof candidate.id === "string"
        ? candidate.id
        : "";
  const userId = rawId.trim();
  const rawName =
    typeof candidate.displayName === "string"
      ? candidate.displayName
      : typeof candidate.name === "string"
        ? candidate.name
        : "";
  const displayName = sanitizeName(rawName);

  if (!userId || !displayName) {
    return null;
  }
  return { userId, displayName };
}

function extractAuthMeta(payload: unknown): PresenceAuthMetadata | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const root = payload as Record<string, unknown>;
  const userObj =
    root.user && typeof root.user === "object" && !Array.isArray(root.user)
      ? (root.user as Record<string, unknown>)
      : null;
  const providersObj =
    root.providers && typeof root.providers === "object" && !Array.isArray(root.providers)
      ? (root.providers as Record<string, unknown>)
      : null;
  const rawProvider = userObj?.provider;
  const provider = rawProvider === "github" || rawProvider === "google" ? rawProvider : null;
  const avatarUrl = typeof userObj?.avatarUrl === "string" ? userObj.avatarUrl : null;

  return {
    provider,
    avatarUrl,
    providers: {
      github: providersObj ? providersObj.github !== false : true,
      google: providersObj ? providersObj.google === true : false,
    },
    turnstileSiteKey: typeof root.turnstileSiteKey === "string" ? root.turnstileSiteKey.trim() : "",
  };
}

export async function probeOptionalAuthSession(
  fetcher: typeof fetch | undefined = typeof fetch === "function" ? fetch : undefined,
): Promise<{ user: PresenceAuthUser | null; meta: PresenceAuthMetadata | null }> {
  if (typeof fetcher !== "function") {
    return { user: null, meta: null };
  }
  try {
    const response = await fetcher(AUTH_ME_ENDPOINT, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!response || !response.ok) {
      return { user: null, meta: null };
    }
    const payload = (await response.json()) as unknown;
    return {
      user: extractAuthUser(payload),
      meta: extractAuthMeta(payload),
    };
  } catch {
    return { user: null, meta: null };
  }
}

/**
 * Non-blocking Phase 3 OAuth hook: lazily probes `/api/auth/me` and silently
 * ignores 404 or network failures so Phase 2 works anonymously with zero errors.
 */
export async function probeOptionalAuthUser(
  fetcher: typeof fetch | undefined = typeof fetch === "function" ? fetch : undefined,
): Promise<PresenceAuthUser | null> {
  const { user } = await probeOptionalAuthSession(fetcher);
  return user;
}

function detectOsHint(): string {
  if (typeof navigator === "undefined") {
    return "Web";
  }
  return detectOsHintFromUserAgent(navigator.userAgent);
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
  private ambientCount = 0;
  private currentRoute = "/";
  private currentSection = "home";
  private connectionCount = 0;
  private savedPref: CursorPrefInput = {};
  private hidden = false;
  private authUser: PresenceAuthUser | null = null;
  private authMeta: PresenceAuthMetadata | null = null;
  private authProbeStarted = false;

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
  private cachedPeers: PeerState[] = [];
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
        peers: this.cachedPeers,
        onlineCount: this.onlineCount,
        ambientCount: this.ambientCount,
        currentRoute: this.currentRoute,
        currentSection: this.currentSection,
        connectionCount: this.connectionCount,
        pref: { ...this.savedPref },
        hidden: this.hidden,
        authUser: this.authUser,
        authMeta: this.authMeta,
      };
    }
    return this.cachedSnapshot;
  }

  start(): void {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    this.savedPref = readStoredPref();
    this.hidden = readHiddenPreference();

    const ctx = readCurrentLocationContext();
    this.currentRoute = ctx.route;
    this.currentSection = ctx.section;
    this.invalidateAndNotify();

    this.bindGlobalListeners();
    this.ensureConnected();
    this.triggerAuthProbeOnce();
  }

  setHidden(hidden: boolean): void {
    const next = Boolean(hidden);
    writeHiddenPreference(next);
    if (this.hidden === next) {
      return;
    }
    this.hidden = next;
    this.invalidateAndNotify();
  }

  setAmbientCount(count: number): void {
    const next = Math.max(0, Math.trunc(count));
    if (this.ambientCount === next) {
      return;
    }
    this.ambientCount = next;
    this.invalidateAndNotify();
  }

  updatePref(partial: CursorPrefInput): void {
    const clean = sanitizeCursorPref(partial);
    const hasChanges =
      clean.style !== undefined || clean.color !== undefined || clean.name !== undefined;
    if (!hasChanges) {
      return;
    }

    this.savedPref = {
      ...this.savedPref,
      ...clean,
    };
    writeStoredPref(this.savedPref);

    if (this.self) {
      this.self = {
        ...this.self,
        style: clean.style ?? this.self.style,
        color: clean.color ?? this.self.color,
        name: clean.name ?? this.self.name,
      };
    }

    this.invalidateAndNotify();
    this.transmitPref(clean);
  }

  sendPref(pref: CursorPrefInput): void {
    this.updatePref(pref);
  }

  private transmitPref(pref: CursorPrefInput): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    const payload: Record<string, unknown> = { t: "pref" };
    if (pref.style !== undefined) payload.style = pref.style;
    if (pref.color !== undefined) payload.color = pref.color;
    if (pref.name !== undefined) payload.name = pref.name;
    if (Object.keys(payload).length <= 1) {
      return;
    }
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // Silent degradation when socket cannot send.
    }
  }

  private triggerAuthProbeOnce(): void {
    if (this.authProbeStarted) {
      return;
    }
    this.authProbeStarted = true;
    void probeOptionalAuthSession().then(({ user, meta }) => {
      if (meta) {
        this.authMeta = meta;
      }
      if (user) {
        this.syncAuthState(user);
      } else if (meta) {
        this.invalidateAndNotify();
      }
    });
  }

  updateAuthDisplayName(displayName: string): void {
    const clean = sanitizeName(displayName);
    if (!clean) {
      return;
    }
    if (this.authUser) {
      this.authUser = {
        ...this.authUser,
        displayName: clean,
      };
    }
    this.updatePref({ name: clean });
    dispatchVisitorProfileUpdated(clean);
  }

  /**
   * Synchronize client presence state when auth status changes (e.g. sign-in or
   * same-page sign-out), reconnecting the socket on logout so server-trusted
   * `X-Presence-Auth-User` identity is dropped immediately.
   */
  syncAuthState(user: PresenceAuthUser | null): void {
    this.authProbeStarted = true;

    if (!user) {
      const wasAuthenticated = Boolean(this.authUser || this.self?.auth);
      this.authUser = null;

      if (wasAuthenticated && this.ws) {
        const oldSocket = this.ws;
        this.stopHeartbeat();
        this.cancelPendingMove();
        this.ws = null;
        this.self = null;
        this.peersMap.clear();
        this.refreshPeersCache();
        this.onlineCount = 0;
        this.reconnectAttempt = 0;
        try {
          oldSocket.close(1000, "auth_logout");
        } catch {
          // Ignore close errors on torn-down sockets.
        }
        this.invalidateAndNotify();
        this.ensureConnected();
        return;
      }

      this.invalidateAndNotify();
      return;
    }

    this.authUser = user;
    if (!this.savedPref.name) {
      if (this.self && (!this.self.auth || this.self.name !== user.displayName)) {
        this.self = {
          ...this.self,
          name: user.displayName,
          auth: true,
        };
        this.transmitPref({ name: user.displayName });
      }
    }
    this.invalidateAndNotify();
  }

  private refreshPeersCache(): void {
    this.cachedPeers = [...this.peersMap.values()];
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
        this.handlePointerMove(
          event.clientX,
          event.clientY,
          (event as { target?: EventTarget | null }).target ?? null,
        );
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

    window.addEventListener("storage", (event) => {
      const isClear = event.key === null;
      let changed = false;

      if (isClear || event.key === CURSORS_HIDDEN_STORAGE_KEY) {
        const nextHidden = readHiddenPreference();
        if (nextHidden !== this.hidden) {
          this.hidden = nextHidden;
          changed = true;
        }
      }

      if (isClear || event.key === CURSORS_PREF_STORAGE_KEY) {
        const nextPref = readStoredPref();
        this.savedPref = nextPref;
        if (this.self) {
          this.self = {
            ...this.self,
            style: nextPref.style ?? this.self.style,
            color: nextPref.color ?? this.self.color,
            name: nextPref.name ?? this.self.name,
          };
        }
        if (
          event.key === CURSORS_PREF_STORAGE_KEY &&
          (nextPref.style !== undefined ||
            nextPref.color !== undefined ||
            nextPref.name !== undefined)
        ) {
          this.transmitPref(nextPref);
        }
        changed = true;
      }

      if (changed) {
        this.invalidateAndNotify();
      }
    });

    document.addEventListener("astro:page-load", () => {
      this.cachedMainRect = null;
      this.handlePageLoad();
    });
  }

  private buildInitialHelloPref(): CursorPrefInput | undefined {
    const pref = sanitizeCursorPref({
      ...this.savedPref,
      name: this.savedPref.name ?? this.authUser?.displayName,
    });
    if (pref.style === undefined && pref.color === undefined && pref.name === undefined) {
      return undefined;
    }
    return pref;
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

      const initialPref = this.buildInitialHelloPref();

      try {
        socket.send(
          JSON.stringify({
            t: "hello",
            route: ctx.route,
            section: ctx.section,
            os: detectOsHint(),
            ...(initialPref ? { pref: initialPref } : {}),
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
      this.refreshPeersCache();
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
        this.refreshPeersCache();

        if (
          !this.savedPref.name &&
          this.authUser &&
          !frame.self.auth &&
          frame.self.name !== this.authUser.displayName
        ) {
          this.self = {
            ...this.self,
            name: this.authUser.displayName,
            auth: true,
          };
          this.transmitPref({ name: this.authUser.displayName });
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
        this.refreshPeersCache();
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
        if (removed) {
          this.refreshPeersCache();
        }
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

  private handlePointerMove(
    clientX: number,
    clientY: number,
    target: EventTarget | null = null,
  ): void {
    if (document.visibilityState === "hidden") {
      this.cancelPendingMove();
      return;
    }

    if (target && typeof (target as Element).closest === "function") {
      const sectionEl = (target as Element).closest<HTMLElement>("[data-cursor-section]");
      const rawSection = sectionEl?.dataset?.cursorSection;
      if (rawSection) {
        const nextSection = sanitizeSection(rawSection, this.currentRoute);
        if (nextSection !== this.currentSection) {
          this.scheduleSectionUpdate(nextSection);
        }
      }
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

  private scheduleSectionUpdate(nextSection: string): void {
    this.currentSection = nextSection;
    if (this.self) {
      this.self = { ...this.self, section: nextSection };
    }
    this.invalidateAndNotify();

    if (this.routeTimer !== null) {
      window.clearTimeout(this.routeTimer);
      this.routeTimer = null;
    }

    if (this.currentRoute === this.lastSentRoute && nextSection === this.lastSentSection) {
      return;
    }

    this.routeTimer = window.setTimeout(() => {
      this.routeTimer = null;
      this.sendRouteUpdate(this.currentRoute, this.currentSection);
    }, ROUTE_DEBOUNCE_MS);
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
    if (this.self) {
      this.self = { ...this.self, route: ctx.route, section: ctx.section };
    }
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
