import {
  HEADER_PRESENCE_AUTH_USER,
  HEADER_PRESENCE_IP_HASH,
  type PresenceUpgradeEnv,
} from "../lib/presence/upgrade";
import {
  MAX_FRAME_BYTES,
  allocateUniqueStyleAndColor,
  clampNormalizedCoord,
  fitAttachmentWithinLimit,
  generateAnonymousName,
  parseClientFrame,
  sanitizeName,
  toPresencePeer,
  utf8ByteLength,
  type CursorAttachment,
  type PresenceAuthUser,
  type PresencePeer,
  type ServerFrame,
} from "../lib/presence/protocol";

export const MAX_ROOM_CONNECTIONS = 500;
export const MAX_CONNECTIONS_PER_IP = 5;
export const RATE_LIMIT_REFILL_PER_SEC = 20;
export const RATE_LIMIT_BURST = 25;
export const VIOLATION_WINDOW_MS = 10_000;
export const MAX_RATE_VIOLATIONS_IN_WINDOW = 50;
export const MAX_INVALID_FRAMES_IN_WINDOW = 5;
export const TOP_ACTIVE_LIMIT = 8;
export const ACTIVE_SLOT_LEASE_MS = 2_500;
export const ROUTE_BUCKET_THRESHOLD = 64;
export const ATTACHMENT_MOVE_SYNC_MS = 5_000;
export const MAX_WELCOME_PEERS = 64;

export interface CursorSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(attachment: unknown): void;
  deserializeAttachment(): unknown;
}

interface SessionState {
  ws: CursorSocket;
  attachment: CursorAttachment;
  announced: boolean;
  customNamed: boolean;
  lastAttachmentSyncAt: number;
  tokens: number;
  lastTokenAt: number;
  violationTimestamps: number[];
  invalidTimestamps: number[];
}

export interface AcceptSocketOptions {
  ipHash: string;
  authUser?: PresenceAuthUser | null;
  sid?: string;
}

export type CanAcceptResult = { ok: true } | { ok: false; status: 429 | 503; reason: string };

const textDecoder = new TextDecoder();

function createSessionId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

function pruneWindow(timestamps: number[], cutoff: number): void {
  while (timestamps.length > 0 && timestamps[0] <= cutoff) {
    timestamps.shift();
  }
}

function safeSend(ws: CursorSocket, payload: string): boolean {
  try {
    ws.send(payload);
    return true;
  } catch {
    return false;
  }
}

function parseAuthUserHeader(raw: string | null): PresenceAuthUser | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.userId !== "string" || !obj.userId.trim()) {
      return null;
    }
    const displayName = sanitizeName(obj.displayName) ?? "Member";
    return {
      userId: obj.userId.trim(),
      displayName,
    };
  } catch {
    return null;
  }
}

/**
 * Pure, runtime-agnostic state machine for CursorRoom.
 * Keeps room state, hibernation attachment serialization, rate limiting,
 * and Top-8 / route-bucketed broadcasting fully testable under Vitest.
 */
export class CursorRoomEngine {
  private readonly sessions = new Map<CursorSocket, SessionState>();
  private readonly bySid = new Map<string, SessionState>();
  private readonly ipCounts = new Map<string, number>();
  private readonly routeActiveSlots = new Map<string, Map<string, number>>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  get size(): number {
    return this.sessions.size;
  }

  getIpConnectionCount(ipHash: string): number {
    return this.ipCounts.get(ipHash) ?? 0;
  }

  getPeersSnapshot(): PresencePeer[] {
    return [...this.sessions.values()].map((s) => toPresencePeer(s.attachment));
  }

  canAccept(ipHash: string): CanAcceptResult {
    if (this.sessions.size >= MAX_ROOM_CONNECTIONS) {
      return { ok: false, status: 503, reason: "room_full" };
    }
    if ((this.ipCounts.get(ipHash) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
      return { ok: false, status: 429, reason: "too_many_connections" };
    }
    return { ok: true };
  }

  restoreFromSockets(sockets: readonly CursorSocket[]): void {
    this.sessions.clear();
    this.bySid.clear();
    this.ipCounts.clear();
    this.routeActiveSlots.clear();

    const currentNow = this.now();
    for (const ws of sockets) {
      let raw: unknown;
      try {
        raw = ws.deserializeAttachment();
      } catch {
        continue;
      }

      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        continue;
      }
      const record = raw as Record<string, unknown>;
      if (
        typeof record.sid !== "string" ||
        !record.sid ||
        typeof record.ipHash !== "string" ||
        !record.ipHash
      ) {
        continue;
      }

      const attachment = fitAttachmentWithinLimit({
        sid: record.sid,
        ipHash: record.ipHash,
        style: typeof record.style === "number" ? record.style : 0,
        color: typeof record.color === "number" ? record.color : 0,
        name: typeof record.name === "string" ? record.name : "Web · Quiet Owl #10",
        auth: Boolean(record.auth),
        route: typeof record.route === "string" ? record.route : "/",
        section: typeof record.section === "string" ? record.section : "home",
        lastActiveAt: typeof record.lastActiveAt === "number" ? record.lastActiveAt : currentNow,
        x: clampNormalizedCoord(record.x),
        y: clampNormalizedCoord(record.y),
      });

      const session: SessionState = {
        ws,
        attachment,
        announced: true,
        customNamed: Boolean(attachment.auth),
        lastAttachmentSyncAt: attachment.lastActiveAt,
        tokens: RATE_LIMIT_BURST,
        lastTokenAt: currentNow,
        violationTimestamps: [],
        invalidTimestamps: [],
      };

      this.sessions.set(ws, session);
      this.bySid.set(attachment.sid, session);
      this.ipCounts.set(attachment.ipHash, (this.ipCounts.get(attachment.ipHash) ?? 0) + 1);
    }

    // Seed active route slots from recently active restored sessions.
    const recentRestored = [...this.sessions.values()]
      .filter((s) => currentNow - s.attachment.lastActiveAt <= ACTIVE_SLOT_LEASE_MS)
      .sort((a, b) => b.attachment.lastActiveAt - a.attachment.lastActiveAt);

    for (const session of recentRestored) {
      let slots = this.routeActiveSlots.get(session.attachment.route);
      if (!slots) {
        slots = new Map<string, number>();
        this.routeActiveSlots.set(session.attachment.route, slots);
      }
      if (slots.size < TOP_ACTIVE_LIMIT) {
        slots.set(session.attachment.sid, session.attachment.lastActiveAt);
      }
    }
  }

  acceptSocket(ws: CursorSocket, options: AcceptSocketOptions): CursorAttachment {
    const currentNow = this.now();
    let sid = options.sid?.slice(0, 12) || createSessionId();
    while (this.bySid.has(sid)) {
      sid = createSessionId();
    }

    const { style, color } = this.allocateStyleAndColor();
    const authUser = options.authUser ?? null;
    const auth = Boolean(authUser);
    const initialName = authUser
      ? (sanitizeName(authUser.displayName) ?? "Member")
      : generateAnonymousName("Web", sid);

    const attachment = fitAttachmentWithinLimit({
      sid,
      ipHash: options.ipHash.slice(0, 16) || "unknown",
      style,
      color,
      name: initialName,
      auth,
      route: "/",
      section: "home",
      lastActiveAt: currentNow,
      x: 0.5,
      y: 0.5,
    });

    const session: SessionState = {
      ws,
      attachment,
      announced: false,
      customNamed: auth,
      lastAttachmentSyncAt: currentNow,
      tokens: RATE_LIMIT_BURST,
      lastTokenAt: currentNow,
      violationTimestamps: [],
      invalidTimestamps: [],
    };

    this.sessions.set(ws, session);
    this.bySid.set(attachment.sid, session);
    this.ipCounts.set(attachment.ipHash, (this.ipCounts.get(attachment.ipHash) ?? 0) + 1);
    this.syncAttachment(session, currentNow, true);

    return attachment;
  }

  handleMessage(ws: CursorSocket, message: string | ArrayBuffer): void {
    const session = this.sessions.get(ws);
    if (!session) {
      return;
    }

    if (typeof message !== "string") {
      if (message.byteLength > MAX_FRAME_BYTES) {
        this.closeSession(ws, 1009, "message_too_big");
        return;
      }
      this.handleTextMessage(session, textDecoder.decode(message));
      return;
    }

    this.handleTextMessage(session, message);
  }

  handleClose(ws: CursorSocket): void {
    const session = this.sessions.get(ws);
    if (!session) {
      return;
    }
    this.removeSession(session);
    if (session.announced) {
      this.broadcastToOthers(session.ws, { t: "leave", sid: session.attachment.sid });
    }
  }

  getActiveRouteSlotSids(route: string): Set<string> {
    const slots = this.routeActiveSlots.get(route);
    if (!slots) {
      return new Set<string>();
    }
    const currentNow = this.now();
    const active = new Set<string>();
    for (const [sid, leasedAt] of slots) {
      const holder = this.bySid.get(sid);
      if (
        holder &&
        holder.attachment.route === route &&
        currentNow - leasedAt <= ACTIVE_SLOT_LEASE_MS
      ) {
        active.add(sid);
      }
    }
    return active;
  }

  getTopActiveSidsForRoute(route: string, limit = TOP_ACTIVE_LIMIT): Set<string> {
    return new Set(this.getTopActiveOrderedForRoute(route, limit));
  }

  private getTopActiveOrderedForRoute(route: string, limit: number): string[] {
    if (limit <= 0) {
      return [];
    }

    const byActivityDesc = (a: SessionState, b: SessionState): number => {
      if (b.attachment.lastActiveAt !== a.attachment.lastActiveAt) {
        return b.attachment.lastActiveAt - a.attachment.lastActiveAt;
      }
      return a.attachment.sid.localeCompare(b.attachment.sid);
    };

    const selected: string[] = [];
    const selectedSet = new Set<string>();

    const activeSlotSessions: SessionState[] = [];
    for (const sid of this.getActiveRouteSlotSids(route)) {
      const holder = this.bySid.get(sid);
      if (holder) {
        activeSlotSessions.push(holder);
      }
    }
    activeSlotSessions.sort(byActivityDesc);
    for (const session of activeSlotSessions) {
      if (selected.length >= limit) {
        return selected;
      }
      selected.push(session.attachment.sid);
      selectedSet.add(session.attachment.sid);
    }

    const sameRoute: SessionState[] = [];
    const others: SessionState[] = [];
    for (const session of this.sessions.values()) {
      if (selectedSet.has(session.attachment.sid)) {
        continue;
      }
      if (session.attachment.route === route) {
        sameRoute.push(session);
      } else {
        others.push(session);
      }
    }

    sameRoute.sort(byActivityDesc);
    for (const session of sameRoute) {
      if (selected.length >= limit) {
        return selected;
      }
      selected.push(session.attachment.sid);
    }

    if (selected.length < limit && others.length > 0) {
      others.sort(byActivityDesc);
      for (const session of others) {
        if (selected.length >= limit) {
          return selected;
        }
        selected.push(session.attachment.sid);
      }
    }

    return selected;
  }

  private handleTextMessage(session: SessionState, raw: string): void {
    if (utf8ByteLength(raw) > MAX_FRAME_BYTES) {
      this.closeSession(session.ws, 1009, "message_too_big");
      return;
    }

    const currentNow = this.now();
    const parsed = parseClientFrame(raw);

    if (!parsed.ok) {
      if (parsed.reason === "message_too_big") {
        this.closeSession(session.ws, 1009, "message_too_big");
        return;
      }
      pruneWindow(session.invalidTimestamps, currentNow - VIOLATION_WINDOW_MS);
      session.invalidTimestamps.push(currentNow);
      if (session.invalidTimestamps.length > MAX_INVALID_FRAMES_IN_WINDOW) {
        this.closeSession(session.ws, 1008, "rate_limited");
      }
      return;
    }

    if (parsed.frame.t === "ping") {
      safeSend(session.ws, "pong");
      return;
    }

    if (!this.consumeRateToken(session, currentNow)) {
      pruneWindow(session.violationTimestamps, currentNow - VIOLATION_WINDOW_MS);
      session.violationTimestamps.push(currentNow);
      if (session.violationTimestamps.length > MAX_RATE_VIOLATIONS_IN_WINDOW) {
        this.closeSession(session.ws, 1008, "rate_limited");
      }
      return;
    }

    const frame = parsed.frame;
    switch (frame.t) {
      case "hello": {
        if (session.attachment.route !== frame.route) {
          this.releaseRouteSlot(session.attachment.route, session.attachment.sid);
        }
        session.attachment.route = frame.route;
        session.attachment.section = frame.section;
        if (!session.attachment.auth && !session.customNamed && frame.os) {
          session.attachment.name = generateAnonymousName(frame.os, session.attachment.sid);
        }
        if (frame.pref) {
          if (frame.pref.style !== undefined) {
            session.attachment.style = frame.pref.style;
          }
          if (frame.pref.color !== undefined) {
            session.attachment.color = frame.pref.color;
          }
          if (frame.pref.name !== undefined) {
            session.attachment.name = frame.pref.name;
            session.customNamed = true;
          }
        }
        session.attachment.lastActiveAt = currentNow;
        this.syncAttachment(session, currentNow, true);

        const selfPeer = toPresencePeer(session.attachment);
        const peers = this.selectWelcomePeers(session);
        safeSend(
          session.ws,
          JSON.stringify({
            t: "welcome",
            self: selfPeer,
            peers,
            onlineCount: this.sessions.size,
          } satisfies ServerFrame),
        );

        const eventType = session.announced ? "update" : "join";
        session.announced = true;
        this.broadcastToOthers(session.ws, { t: eventType, peer: selfPeer });
        return;
      }

      case "route": {
        if (session.attachment.route !== frame.route) {
          this.releaseRouteSlot(session.attachment.route, session.attachment.sid);
        }
        session.attachment.route = frame.route;
        session.attachment.section = frame.section;
        session.attachment.lastActiveAt = currentNow;
        this.syncAttachment(session, currentNow, true);

        const peer = toPresencePeer(session.attachment);
        const wasAnnounced = session.announced;
        const eventType = wasAnnounced ? "update" : "join";
        session.announced = true;
        if (wasAnnounced) {
          safeSend(session.ws, JSON.stringify({ t: "update", peer } satisfies ServerFrame));
        }
        this.broadcastToOthers(session.ws, {
          t: eventType,
          peer,
        });
        return;
      }

      case "pref": {
        if (frame.style !== undefined) {
          session.attachment.style = frame.style;
        }
        if (frame.color !== undefined) {
          session.attachment.color = frame.color;
        }
        if (frame.name !== undefined) {
          session.attachment.name = frame.name;
          session.customNamed = true;
        }
        session.attachment.lastActiveAt = currentNow;
        this.syncAttachment(session, currentNow, true);

        const peer = toPresencePeer(session.attachment);
        const wasAnnounced = session.announced;
        const eventType = wasAnnounced ? "update" : "join";
        session.announced = true;
        if (wasAnnounced) {
          safeSend(session.ws, JSON.stringify({ t: "update", peer } satisfies ServerFrame));
        }
        this.broadcastToOthers(session.ws, {
          t: eventType,
          peer,
        });
        return;
      }

      case "move": {
        const hasMoveSlot = this.acquireOrRefreshMoveSlot(session, currentNow);

        session.attachment.x = frame.x;
        session.attachment.y = frame.y;
        session.attachment.lastActiveAt = currentNow;
        this.syncAttachment(session, currentNow, false);

        if (!hasMoveSlot) {
          return;
        }

        if (!session.announced) {
          session.announced = true;
          this.broadcastToOthers(session.ws, {
            t: "join",
            peer: toPresencePeer(session.attachment),
          });
        }

        const movePayload = JSON.stringify({
          t: "move",
          sid: session.attachment.sid,
          x: session.attachment.x,
          y: session.attachment.y,
        } satisfies ServerFrame);

        const routeBucketOnly = this.sessions.size > ROUTE_BUCKET_THRESHOLD;
        const senderSid = session.attachment.sid;
        const topCache = new Map<string, { top8: Set<string>; top9: Set<string> }>();
        const getRouteTop = (targetRoute: string) => {
          let cached = topCache.get(targetRoute);
          if (!cached) {
            const ordered = this.getTopActiveOrderedForRoute(targetRoute, TOP_ACTIVE_LIMIT + 1);
            cached = {
              top8: new Set(ordered.slice(0, TOP_ACTIVE_LIMIT)),
              top9: new Set(ordered),
            };
            topCache.set(targetRoute, cached);
          }
          return cached;
        };

        for (const peerSession of this.sessions.values()) {
          if (peerSession.ws === session.ws) {
            continue;
          }
          const peerRoute = peerSession.attachment.route;
          if (routeBucketOnly && peerRoute !== session.attachment.route) {
            continue;
          }
          const { top8, top9 } = getRouteTop(peerRoute);
          const isRelevant =
            top8.has(senderSid) || (top8.has(peerSession.attachment.sid) && top9.has(senderSid));
          if (!isRelevant) {
            continue;
          }
          safeSend(peerSession.ws, movePayload);
        }
      }
    }
  }

  private consumeRateToken(session: SessionState, currentNow: number): boolean {
    const elapsedMs = Math.max(0, currentNow - session.lastTokenAt);
    session.tokens = Math.min(
      RATE_LIMIT_BURST,
      session.tokens + (elapsedMs / 1000) * RATE_LIMIT_REFILL_PER_SEC,
    );
    session.lastTokenAt = currentNow;

    if (session.tokens >= 1) {
      session.tokens -= 1;
      return true;
    }
    return false;
  }

  private syncAttachment(session: SessionState, currentNow: number, immediate: boolean): void {
    if (!immediate && currentNow - session.lastAttachmentSyncAt < ATTACHMENT_MOVE_SYNC_MS) {
      return;
    }
    session.attachment = fitAttachmentWithinLimit(session.attachment);
    session.lastAttachmentSyncAt = currentNow;
    try {
      session.ws.serializeAttachment(session.attachment);
    } catch {
      // Ignore attachment serialization failures on closing sockets.
    }
  }

  private allocateStyleAndColor(): { style: number; color: number } {
    return allocateUniqueStyleAndColor(
      Array.from(this.sessions.values(), (session) => session.attachment),
    );
  }

  private selectWelcomePeers(selfSession: SessionState): PresencePeer[] {
    const others: SessionState[] = [];
    for (const session of this.sessions.values()) {
      if (session.ws !== selfSession.ws) {
        others.push(session);
      }
    }

    others.sort((a, b) => {
      const aSame = a.attachment.route === selfSession.attachment.route ? 1 : 0;
      const bSame = b.attachment.route === selfSession.attachment.route ? 1 : 0;
      if (bSame !== aSame) {
        return bSame - aSame;
      }
      if (b.attachment.lastActiveAt !== a.attachment.lastActiveAt) {
        return b.attachment.lastActiveAt - a.attachment.lastActiveAt;
      }
      return a.attachment.sid.localeCompare(b.attachment.sid);
    });

    return others.slice(0, MAX_WELCOME_PEERS).map((s) => toPresencePeer(s.attachment));
  }

  private broadcastToOthers(sender: CursorSocket, frame: ServerFrame): void {
    if (this.sessions.size <= 1) {
      return;
    }
    const payload = JSON.stringify(frame);
    for (const session of this.sessions.values()) {
      if (session.ws !== sender) {
        safeSend(session.ws, payload);
      }
    }
  }

  private acquireOrRefreshMoveSlot(session: SessionState, currentNow: number): boolean {
    const route = session.attachment.route;
    const sid = session.attachment.sid;
    let slots = this.routeActiveSlots.get(route);
    if (!slots) {
      slots = new Map<string, number>();
      this.routeActiveSlots.set(route, slots);
    }

    if (slots.has(sid)) {
      slots.set(sid, currentNow);
      return true;
    }

    for (const [holderSid, leasedAt] of slots) {
      const holder = this.bySid.get(holderSid);
      if (
        !holder ||
        holder.attachment.route !== route ||
        currentNow - leasedAt > ACTIVE_SLOT_LEASE_MS
      ) {
        slots.delete(holderSid);
      }
    }

    if (slots.size < TOP_ACTIVE_LIMIT) {
      slots.set(sid, currentNow);
      return true;
    }

    return false;
  }

  private releaseRouteSlot(route: string, sid: string): void {
    const slots = this.routeActiveSlots.get(route);
    if (!slots) {
      return;
    }
    slots.delete(sid);
    if (slots.size === 0) {
      this.routeActiveSlots.delete(route);
    }
  }

  private removeSession(session: SessionState): void {
    this.sessions.delete(session.ws);
    this.bySid.delete(session.attachment.sid);
    this.releaseRouteSlot(session.attachment.route, session.attachment.sid);
    const currentCount = this.ipCounts.get(session.attachment.ipHash) ?? 0;
    if (currentCount <= 1) {
      this.ipCounts.delete(session.attachment.ipHash);
    } else {
      this.ipCounts.set(session.attachment.ipHash, currentCount - 1);
    }
  }

  private closeSession(ws: CursorSocket, code: number, reason: string): void {
    const session = this.sessions.get(ws);
    if (session) {
      this.removeSession(session);
      if (session.announced) {
        this.broadcastToOthers(ws, { t: "leave", sid: session.attachment.sid });
      }
    }
    try {
      ws.close(code, reason);
    } catch {
      // Socket may already be closed.
    }
  }
}

export class CursorRoom implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly engine: CursorRoomEngine;

  constructor(ctx: DurableObjectState, _env: PresenceUpgradeEnv) {
    this.ctx = ctx;
    this.engine = new CursorRoomEngine();

    if (typeof WebSocketRequestResponsePair !== "undefined") {
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    }

    this.engine.restoreFromSockets(this.ctx.getWebSockets());
  }

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const ipHash = request.headers.get(HEADER_PRESENCE_IP_HASH)?.trim() || "unknown";
    const capacity = this.engine.canAccept(ipHash);
    if (!capacity.ok) {
      return new Response(capacity.reason, {
        status: capacity.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const authUser = parseAuthUserHeader(request.headers.get(HEADER_PRESENCE_AUTH_USER));
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    this.engine.acceptSocket(server, { ipHash, authUser });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    this.engine.handleMessage(ws, message);
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    this.engine.handleClose(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // Socket may already be closed.
    }
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    this.engine.handleClose(ws);
  }
}
