import { describe, expect, it, vi } from "vitest";
import {
  computeReconnectDelayMs,
  normalizePointerPosition,
} from "../src/components/cursors/ws-client";
import {
  CursorRoom,
  CursorRoomEngine,
  MAX_CONNECTIONS_PER_IP,
  MAX_ROOM_CONNECTIONS,
  type CursorSocket,
} from "../src/durable-objects/cursor-room";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_FRAME_BYTES,
  clampNormalizedCoord,
  fitAttachmentWithinLimit,
  generateAnonymousName,
  parseClientFrame,
  sanitizeName,
  utf8ByteLength,
  type ServerFrame,
} from "../src/lib/presence/protocol";

class MockCursorSocket implements CursorSocket {
  sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  private attachment: unknown = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
  }

  serializeAttachment(attachment: unknown): void {
    this.attachment = structuredClone(attachment);
  }

  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }

  parsedFrames(): ServerFrame[] {
    return this.sent.filter((raw) => raw !== "pong").map((raw) => JSON.parse(raw) as ServerFrame);
  }
}

describe("Presence protocol & client coordinate helpers", () => {
  it("clamps coordinates, sanitizes unsafe names, and enforces < 256B attachments", () => {
    expect(clampNormalizedCoord(-0.25)).toBe(0);
    expect(clampNormalizedCoord(1.8)).toBe(1);
    expect(clampNormalizedCoord(Number.NaN, 0.5)).toBe(0.5);

    expect(sanitizeName("  <Alice>\u200B\u0007  ")).toBe("Alice");
    expect(sanitizeName("   \u200B  ")).toBeNull();

    for (const os of ["Mac", "Win", "Linux", "iOS", "Android", "Web"]) {
      const anon = generateAnonymousName(os, "seed-12345");
      expect([...anon].length).toBeLessThanOrEqual(20);
      expect(anon).toMatch(/#\d{2}$/);
    }

    const oversized = fitAttachmentWithinLimit({
      sid: "12345678",
      ipHash: "0123456789abcdef",
      style: 3,
      color: 7,
      name: "测".repeat(20),
      auth: true,
      route: "/zh/products/very-long-product-slug-example",
      section: "very-long-section-identifier",
      lastActiveAt: 1796385500000,
      x: 0.456789,
      y: 0.987654,
    });
    expect(utf8ByteLength(JSON.stringify(oversized))).toBeLessThan(MAX_ATTACHMENT_BYTES);
  });

  it("rejects > 512B frames and invalid JSON cleanly in parseClientFrame", () => {
    const bigPayload = JSON.stringify({
      t: "route",
      route: `/${"a".repeat(600)}`,
      section: "home",
    });
    expect(utf8ByteLength(bigPayload)).toBeGreaterThan(MAX_FRAME_BYTES);
    expect(parseClientFrame(bigPayload)).toEqual({ ok: false, reason: "message_too_big" });

    expect(parseClientFrame("{broken")).toEqual({ ok: false, reason: "invalid_json" });
    expect(parseClientFrame("ping")).toEqual({ ok: true, frame: { t: "ping" } });
    expect(parseClientFrame(JSON.stringify({ t: "move", x: 1.5, y: -0.5 }))).toEqual({
      ok: true,
      frame: { t: "move", x: 1, y: 0 },
    });
  });

  it("normalizes pointer positions relative to main content container and bounds backoff jitter", () => {
    const pos = normalizePointerPosition(640, 360, 1280, 720, { left: 128, width: 1024 });
    expect(pos).toEqual({ x: 0.5, y: 0.5 });

    const outOfBounds = normalizePointerPosition(50, 900, 1280, 720, { left: 128, width: 1024 });
    expect(outOfBounds).toEqual({ x: 0, y: 1 });

    expect(computeReconnectDelayMs(0, 0)).toBe(800);
    expect(computeReconnectDelayMs(0, 1)).toBe(1200);
    expect(computeReconnectDelayMs(10, 0.5)).toBe(30_000);
  });
});

describe("CursorRoomEngine & Durable Object Hibernation", () => {
  it("restores full room state from getWebSockets() + deserializeAttachment() after Hibernation", () => {
    let clock = 1000;
    const engine1 = new CursorRoomEngine(() => clock);
    const wsA = new MockCursorSocket();
    const wsB = new MockCursorSocket();

    engine1.acceptSocket(wsA, { ipHash: "ip-hash-aaaaaaaa", sid: "sidA" });
    engine1.handleMessage(
      wsA,
      JSON.stringify({
        t: "hello",
        route: "/zh/products",
        section: "products",
        os: "Mac",
        pref: { style: 2, color: 4, name: "Jason" },
      }),
    );

    clock = 6500;
    engine1.handleMessage(wsA, JSON.stringify({ t: "move", x: 0.25, y: 0.75 }));

    engine1.acceptSocket(wsB, {
      ipHash: "ip-hash-bbbbbbbb",
      sid: "sidB",
      authUser: { userId: "u1", displayName: "Owner" },
    });
    engine1.handleMessage(wsB, JSON.stringify({ t: "hello", route: "/weekly", section: "weekly" }));

    // Simulate DO eviction and Hibernation wakeup with a brand-new CursorRoom instance
    const setWebSocketAutoResponse = vi.fn();
    const fakeState = {
      getWebSockets: () => [wsA, wsB] as unknown as WebSocket[],
      setWebSocketAutoResponse,
    } as unknown as DurableObjectState;

    const OriginalPair = (globalThis as { WebSocketRequestResponsePair?: unknown })
      .WebSocketRequestResponsePair;
    class FakePair {
      request: string;
      response: string;
      constructor(req: string, res: string) {
        this.request = req;
        this.response = res;
      }
    }
    (globalThis as { WebSocketRequestResponsePair?: unknown }).WebSocketRequestResponsePair =
      FakePair;

    try {
      const room = new CursorRoom(fakeState, {});
      expect(setWebSocketAutoResponse).toHaveBeenCalledTimes(1);
      const pairArg = setWebSocketAutoResponse.mock.calls[0][0] as FakePair;
      expect(pairArg.request).toBe("ping");
      expect(pairArg.response).toBe("pong");
      expect(room).toBeInstanceOf(CursorRoom);
    } finally {
      (globalThis as { WebSocketRequestResponsePair?: unknown }).WebSocketRequestResponsePair =
        OriginalPair;
    }

    const engine2 = new CursorRoomEngine(() => 7000);
    engine2.restoreFromSockets([wsA, wsB]);

    expect(engine2.size).toBe(2);
    expect(engine2.getIpConnectionCount("ip-hash-aaaaaaaa")).toBe(1);
    expect(engine2.getIpConnectionCount("ip-hash-bbbbbbbb")).toBe(1);
    expect(engine2.getPeersSnapshot()).toEqual([
      {
        sid: "sidA",
        style: 2,
        color: 4,
        name: "Jason",
        auth: false,
        route: "/zh/products",
        section: "products",
        x: 0.25,
        y: 0.75,
      },
      {
        sid: "sidB",
        style: 0,
        color: 0,
        name: "Owner",
        auth: true,
        route: "/weekly",
        section: "weekly",
        x: 0.5,
        y: 0.5,
      },
    ]);
  });

  it("enforces 5 connections per ipHash (429 on 6th) and 500 max room connections (503 on 501st)", () => {
    const engine = new CursorRoomEngine(() => 1000);
    const sameIpSockets: MockCursorSocket[] = [];

    for (let i = 0; i < MAX_CONNECTIONS_PER_IP; i += 1) {
      expect(engine.canAccept("same-ip-hash")).toEqual({ ok: true });
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: "same-ip-hash" });
      sameIpSockets.push(ws);
    }

    expect(engine.canAccept("same-ip-hash")).toEqual({
      ok: false,
      status: 429,
      reason: "too_many_connections",
    });

    // Closing one frees a slot for that ipHash
    engine.handleClose(sameIpSockets[0]);
    expect(engine.canAccept("same-ip-hash")).toEqual({ ok: true });

    // Fill room up to MAX_ROOM_CONNECTIONS (currently 4 occupied)
    for (let i = 4; i < MAX_ROOM_CONNECTIONS; i += 1) {
      const ipHash = `ip-${String(i).padStart(8, "0")}`;
      expect(engine.canAccept(ipHash)).toEqual({ ok: true });
      engine.acceptSocket(new MockCursorSocket(), { ipHash });
    }

    expect(engine.size).toBe(MAX_ROOM_CONNECTIONS);
    expect(engine.canAccept("brand-new-ip")).toEqual({
      ok: false,
      status: 503,
      reason: "room_full",
    });
  });

  it("closes > 512B frames with 1009, drops > 20 msg/s moves, and closes > 50 violations or > 5 invalid JSON with 1008", () => {
    const engine = new CursorRoomEngine(() => 10_000);
    const observer = new MockCursorSocket();
    const attacker = new MockCursorSocket();

    engine.acceptSocket(observer, { ipHash: "observer-ip", sid: "obs" });
    engine.handleMessage(observer, JSON.stringify({ t: "hello", route: "/", section: "home" }));

    engine.acceptSocket(attacker, { ipHash: "attacker-ip", sid: "atk" });
    engine.handleMessage(attacker, JSON.stringify({ t: "hello", route: "/", section: "home" }));
    observer.sent = [];

    // 1. Oversized frame (> 512B) immediately closes 1009
    const bigWs = new MockCursorSocket();
    engine.acceptSocket(bigWs, { ipHash: "big-frame-ip", sid: "big" });
    engine.handleMessage(bigWs, "x".repeat(MAX_FRAME_BYTES + 1));
    expect(bigWs.closed).toEqual({ code: 1009, reason: "message_too_big" });

    // 2. Burst of 24 remaining tokens passes (hello consumed 1 of 25), then next 5 moves drop silently
    for (let i = 0; i < 24; i += 1) {
      engine.handleMessage(attacker, JSON.stringify({ t: "move", x: 0.1, y: 0.1 }));
    }
    expect(observer.sent.length).toBe(24);
    expect(attacker.closed).toBeNull();

    observer.sent = [];
    for (let i = 0; i < 5; i += 1) {
      engine.handleMessage(attacker, JSON.stringify({ t: "move", x: 0.9, y: 0.9 }));
    }
    expect(observer.sent).toHaveLength(0);
    expect(attacker.closed).toBeNull();

    // 3. > 50 rate violations within 10s triggers 1008 close
    for (let i = 0; i < 46; i += 1) {
      engine.handleMessage(attacker, JSON.stringify({ t: "move", x: 0.9, y: 0.9 }));
    }
    expect(attacker.closed).toEqual({ code: 1008, reason: "rate_limited" });

    // 4. > 5 invalid JSON frames within 10s triggers 1008 close
    const badJsonWs = new MockCursorSocket();
    engine.acceptSocket(badJsonWs, { ipHash: "bad-json-ip", sid: "bad" });
    for (let i = 0; i < 5; i += 1) {
      engine.handleMessage(badJsonWs, "{not-json");
    }
    expect(badJsonWs.closed).toBeNull();
    engine.handleMessage(badJsonWs, "{not-json");
    expect(badJsonWs.closed).toEqual({ code: 1008, reason: "rate_limited" });
  });

  it("suppresses move fanout for connections outside Top-8 active set and route-buckets when > 64 peers", () => {
    let clock = 1_000;
    const engine = new CursorRoomEngine(() => clock);

    // Inactive client connects at t=1000
    const coldClient = new MockCursorSocket();
    engine.acceptSocket(coldClient, { ipHash: "cold-ip", sid: "cold" });
    engine.handleMessage(coldClient, JSON.stringify({ t: "hello", route: "/", section: "home" }));

    // 8 newer active clients connect and stay active at t=2000..2008
    const topClients: MockCursorSocket[] = [];
    for (let i = 0; i < 8; i += 1) {
      clock = 2_000 + i;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `top-ip-${i}`, sid: `top-${i}` });
      engine.handleMessage(ws, JSON.stringify({ t: "hello", route: "/", section: "home" }));
      topClients.push(ws);
    }

    for (const ws of topClients) {
      ws.sent = [];
    }

    // Cold client is outside Top-8 when it sends move -> zero fanout broadcast
    clock = 3_000;
    engine.handleMessage(coldClient, JSON.stringify({ t: "move", x: 0.3, y: 0.4 }));
    for (const ws of topClients) {
      expect(ws.sent).toHaveLength(0);
    }

    // Top-8 client sends move -> broadcasts to all peers
    clock = 3_050;
    engine.handleMessage(topClients[7], JSON.stringify({ t: "move", x: 0.7, y: 0.8 }));
    expect(coldClient.parsedFrames().some((f) => f.t === "move" && f.sid === "top-7")).toBe(true);

    // Add peers on /zh until total room size > 64 -> move on / only fans out to same-route peers
    const zhPeers: MockCursorSocket[] = [];
    for (let i = 0; i < 60; i += 1) {
      clock = 4_000 + i;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `zh-ip-${i}`, sid: `zh-${i}` });
      engine.handleMessage(ws, JSON.stringify({ t: "hello", route: "/zh", section: "home" }));
      zhPeers.push(ws);
    }
    expect(engine.size).toBeGreaterThan(64);

    for (const ws of zhPeers) {
      ws.sent = [];
    }
    topClients[0].sent = [];

    // Ensure topClients[7] is in Top-8 for "/"
    clock = 5_000;
    engine.handleMessage(topClients[7], JSON.stringify({ t: "move", x: 0.6, y: 0.6 }));
    expect(topClients[0].parsedFrames().some((f) => f.t === "move" && f.sid === "top-7")).toBe(
      true,
    );
    for (const zhWs of zhPeers) {
      expect(zhWs.sent).toHaveLength(0);
    }
  });
});
