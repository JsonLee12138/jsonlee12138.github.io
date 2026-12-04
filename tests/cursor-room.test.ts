import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PresenceWsClient,
  computeReconnectDelayMs,
  normalizePointerPosition,
} from "../src/components/cursors/ws-client";
import {
  ACTIVE_SLOT_LEASE_MS,
  CursorRoom,
  CursorRoomEngine,
  MAX_CONNECTIONS_PER_IP,
  MAX_ROOM_CONNECTIONS,
  type CursorSocket,
} from "../src/durable-objects/cursor-room";
import {
  CURSOR_COLOR_COUNT,
  CURSOR_STYLE_COUNT,
  MAX_ATTACHMENT_BYTES,
  MAX_FRAME_BYTES,
  allocateUniqueStyleAndColor,
  clampNormalizedCoord,
  fitAttachmentWithinLimit,
  generateAnonymousName,
  getCursorAccentColor,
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

    // Worst-case all-CJK and all-Emoji multi-byte UTF-8 payloads must never exceed 255B or split surrogates
    for (const worstCase of [
      {
        route: `/${"测".repeat(19)}`,
        section: "测".repeat(10),
        name: "测".repeat(20),
      },
      {
        route: `/${"🚀".repeat(19)}`,
        section: "🚀".repeat(10),
        name: "🚀".repeat(20),
      },
    ]) {
      const fitted = fitAttachmentWithinLimit({
        sid: "12345678",
        ipHash: "0123456789abcdef",
        style: 3,
        color: 7,
        name: worstCase.name,
        auth: true,
        route: worstCase.route,
        section: worstCase.section,
        lastActiveAt: 1796385500000,
        x: 0.5,
        y: 0.5,
      });
      const json = JSON.stringify(fitted);
      expect(utf8ByteLength(json)).toBeLessThan(MAX_ATTACHMENT_BYTES);
      expect(json.includes("\uFFFD")).toBe(false);
    }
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

  it("strips HTML/script tags, zero-width & control chars, clamps 1..20 chars, and maps dark/light palette", () => {
    expect(sanitizeName("<script>alert(1)</script>")).toBeNull();
    expect(sanitizeName("<sc\u200Bript>alert(1)</script>")).toBeNull();
    expect(sanitizeName("<sc\u200Bript>alert(1)</script>Neo")).toBe("Neo");
    expect(sanitizeName("<script>alert(1)</script>Neo")).toBe("Neo");
    expect(sanitizeName('<img src=x onerror="alert(1)">Bob')).toBe("Bob");
    expect(sanitizeName("<b>Json</b>\u200B\u202E\u0000")).toBe("Json");
    expect(sanitizeName("abcdefghijklmnopqrstuvwxyz")).toBe("abcdefghijklmnopqrst");
    expect([...(sanitizeName("测试🌟".repeat(12)) ?? "")].length).toBe(20);

    expect(
      parseClientFrame(JSON.stringify({ t: "pref", name: "<script>alert(1)</script>" })),
    ).toEqual({
      ok: false,
      reason: "invalid_frame",
    });

    expect(getCursorAccentColor(0, "dark")).toBe("#58F2B6");
    expect(getCursorAccentColor(0, "light")).toBe("#047857");
    expect(getCursorAccentColor(99, "dark")).toBe("#F4F4F5");
    expect(getCursorAccentColor(Number.NaN, "dark")).toBe("#58F2B6");
  });

  it("allocates unique (style, color) across 12+ peers: first 8 styles distinct, 9th+ staggers colors", () => {
    const allocated: Array<{ style: number; color: number }> = [];
    for (let i = 0; i < 16; i += 1) {
      const next = allocateUniqueStyleAndColor(allocated);
      expect(next.style).toBeGreaterThanOrEqual(0);
      expect(next.style).toBeLessThan(CURSOR_STYLE_COUNT);
      expect(next.color).toBeGreaterThanOrEqual(0);
      expect(next.color).toBeLessThan(CURSOR_COLOR_COUNT);
      allocated.push(next);
    }

    const firstEightStyles = new Set(allocated.slice(0, 8).map((item) => item.style));
    expect(firstEightStyles.size).toBe(8);

    const pairs = new Set(allocated.map((item) => `${item.style}:${item.color}`));
    expect(pairs.size).toBe(16);
    expect(allocated[8].style).not.toBeUndefined();
    expect(allocated[8].color).not.toBe(allocated[0].color);

    // Skewed room: if style 0 has all 10 colors occupied while styles 1..7 have fewer, pick an available style
    const skewed: Array<{ style: number; color: number }> = [];
    for (let c = 0; c < CURSOR_COLOR_COUNT; c += 1) {
      skewed.push({ style: 0, color: c });
    }
    const nextAfterSkew = allocateUniqueStyleAndColor(skewed);
    expect(nextAfterSkew.style).not.toBe(0);
    expect(
      skewed.some((p) => p.style === nextAfterSkew.style && p.color === nextAfterSkew.color),
    ).toBe(false);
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

  it("suppresses move fanout for connections outside Top-8 active set without livelock and route-buckets when > 64 peers", () => {
    let clock = 1_000;
    const engine = new CursorRoomEngine(() => clock);

    // Cold client joins at t=1000 without claiming a move slot yet
    const coldClient = new MockCursorSocket();
    engine.acceptSocket(coldClient, { ipHash: "cold-ip", sid: "cold" });
    engine.handleMessage(coldClient, JSON.stringify({ t: "hello", route: "/", section: "home" }));

    // 8 active clients join and claim the 8 sticky move slots
    const topClients: MockCursorSocket[] = [];
    for (let i = 0; i < 8; i += 1) {
      clock = 2_000 + i;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `top-ip-${i}`, sid: `top-${i}` });
      engine.handleMessage(ws, JSON.stringify({ t: "hello", route: "/", section: "home" }));
      engine.handleMessage(ws, JSON.stringify({ t: "move", x: 0.2, y: 0.2 }));
      topClients.push(ws);
    }

    // Add a 10th client as well -> 10 total clients on "/"
    const tenthClient = new MockCursorSocket();
    engine.acceptSocket(tenthClient, { ipHash: "tenth-ip", sid: "tenth" });
    engine.handleMessage(tenthClient, JSON.stringify({ t: "hello", route: "/", section: "home" }));

    for (const ws of [...topClients, coldClient, tenthClient]) {
      ws.sent = [];
    }

    // Multiple rounds of concurrent moves across all 10 clients:
    // the 8 slot holders continue broadcasting 100% (no livelock), while cold & tenth are suppressed.
    for (let round = 0; round < 3; round += 1) {
      clock += 100;
      for (let i = 0; i < 8; i += 1) {
        engine.handleMessage(
          topClients[i],
          JSON.stringify({ t: "move", x: 0.4 + round * 0.1, y: 0.5 }),
        );
      }
      engine.handleMessage(coldClient, JSON.stringify({ t: "move", x: 0.3, y: 0.4 }));
      engine.handleMessage(tenthClient, JSON.stringify({ t: "move", x: 0.9, y: 0.9 }));
    }

    const observerFrames = coldClient.parsedFrames().filter((f) => f.t === "move");
    expect(observerFrames).toHaveLength(24);
    expect(topClients[0].parsedFrames().some((f) => f.t === "move" && f.sid === "cold")).toBe(
      false,
    );
    expect(topClients[0].parsedFrames().some((f) => f.t === "move" && f.sid === "tenth")).toBe(
      false,
    );

    // When a slot holder goes idle past lease TTL, waiting coldClient takes over the freed slot smoothly
    clock += ACTIVE_SLOT_LEASE_MS + 100;
    for (let i = 1; i < 8; i += 1) {
      // Only top-1..top-7 stay active; top-0 expired
      engine.handleMessage(topClients[i], JSON.stringify({ t: "move", x: 0.55, y: 0.55 }));
    }
    topClients[1].sent = [];
    engine.handleMessage(coldClient, JSON.stringify({ t: "move", x: 0.33, y: 0.44 }));
    expect(topClients[1].parsedFrames().some((f) => f.t === "move" && f.sid === "cold")).toBe(true);

    // Add peers on /zh until total room size > 64 -> move on / only fans out to same-route peers
    const zhPeers: MockCursorSocket[] = [];
    for (let i = 0; i < 60; i += 1) {
      clock += 10;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `zh-ip-${i}`, sid: `zh-${i}` });
      engine.handleMessage(ws, JSON.stringify({ t: "hello", route: "/zh", section: "home" }));
      zhPeers.push(ws);
    }
    expect(engine.size).toBeGreaterThan(64);

    for (const ws of zhPeers) {
      ws.sent = [];
    }
    topClients[1].sent = [];

    clock += 50;
    engine.handleMessage(topClients[7], JSON.stringify({ t: "move", x: 0.6, y: 0.6 }));
    expect(topClients[1].parsedFrames().some((f) => f.t === "move" && f.sid === "top-7")).toBe(
      true,
    );
    for (const zhWs of zhPeers) {
      expect(zhWs.sent).toHaveLength(0);
    }
  });

  it("assigns unique (style, color) for 12 sequential room joins and broadcasts sanitized pref updates with attachment sync", () => {
    let clock = 10_000;
    const engine = new CursorRoomEngine(() => clock);
    const sockets: MockCursorSocket[] = [];
    const joinedStyles: number[] = [];
    const joinedPairs = new Set<string>();

    for (let i = 0; i < 12; i += 1) {
      clock += 10;
      const ws = new MockCursorSocket();
      const attachment = engine.acceptSocket(ws, { ipHash: `room-ip-${i}`, sid: `p-${i}` });
      engine.handleMessage(
        ws,
        JSON.stringify({
          t: "hello",
          route: "/",
          section: "home",
          os: "Mac",
        }),
      );
      sockets.push(ws);
      joinedStyles.push(attachment.style);
      joinedPairs.add(`${attachment.style}:${attachment.color}`);
    }

    expect(new Set(joinedStyles.slice(0, 8)).size).toBe(8);
    expect(joinedPairs.size).toBe(12);

    // Clear outbound buffers before pref update
    for (const ws of sockets) {
      ws.sent = [];
    }

    // Peer 0 updates style, color, and dirty nickname -> sanitized, persisted in attachment, echoed to self & broadcast to all peers
    clock += 50;
    engine.handleMessage(
      sockets[0],
      JSON.stringify({
        t: "pref",
        style: 5,
        color: 7,
        name: "  <script>x</script><b>Alice</b>\u200B12345678901234567890  ",
      }),
    );

    const selfUpdate = sockets[0].parsedFrames().find((f) => f.t === "update");
    expect(selfUpdate).toBeDefined();
    if (selfUpdate && selfUpdate.t === "update") {
      expect(selfUpdate.peer.sid).toBe("p-0");
      expect(selfUpdate.peer.style).toBe(5);
      expect(selfUpdate.peer.color).toBe(7);
      expect(selfUpdate.peer.name).toBe("Alice123456789012345");
      expect([...selfUpdate.peer.name].length).toBe(20);
    }

    for (let i = 1; i < sockets.length; i += 1) {
      const peerUpdate = sockets[i].parsedFrames().find((f) => f.t === "update");
      expect(peerUpdate).toBeDefined();
      if (peerUpdate && peerUpdate.t === "update") {
        expect(peerUpdate.peer.sid).toBe("p-0");
        expect(peerUpdate.peer.style).toBe(5);
        expect(peerUpdate.peer.color).toBe(7);
        expect(peerUpdate.peer.name).toBe("Alice123456789012345");
      }
    }

    const persisted = sockets[0].deserializeAttachment() as {
      style: number;
      color: number;
      name: string;
    };
    expect(persisted.style).toBe(5);
    expect(persisted.color).toBe(7);
    expect(persisted.name).toBe("Alice123456789012345");
  });

  it("enforces Top-8 active selection (same-route > recent activity) and move fanout trimming across 30+ concurrent peers", () => {
    let clock = 50_000;
    const engine = new CursorRoomEngine(() => clock);

    const homeSockets: MockCursorSocket[] = [];
    const ruumSockets: MockCursorSocket[] = [];
    const weeklySockets: MockCursorSocket[] = [];

    // 12 peers on "/", 10 peers on "/zh/products/ruum", 8 peers on "/weekly" -> 30 total concurrent peers
    for (let i = 0; i < 12; i += 1) {
      clock += 10;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `h-ip-${i}`, sid: `home-${String(i).padStart(2, "0")}` });
      engine.handleMessage(ws, JSON.stringify({ t: "hello", route: "/", section: "home-hero" }));
      homeSockets.push(ws);
    }

    for (let i = 0; i < 10; i += 1) {
      clock += 10;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `r-ip-${i}`, sid: `ruum-${String(i).padStart(2, "0")}` });
      engine.handleMessage(
        ws,
        JSON.stringify({ t: "hello", route: "/zh/products/ruum", section: "product-ruum" }),
      );
      ruumSockets.push(ws);
    }

    for (let i = 0; i < 8; i += 1) {
      clock += 10;
      const ws = new MockCursorSocket();
      engine.acceptSocket(ws, { ipHash: `w-ip-${i}`, sid: `week-${String(i).padStart(2, "0")}` });
      engine.handleMessage(
        ws,
        JSON.stringify({ t: "hello", route: "/weekly", section: "weekly-001" }),
      );
      weeklySockets.push(ws);
    }

    expect(engine.size).toBe(30);

    // Explicitly refresh move activity on the newest 8 peers of "/" (home-04..home-11)
    for (let i = 4; i < 12; i += 1) {
      clock += 5;
      engine.handleMessage(
        homeSockets[i],
        JSON.stringify({ t: "move", x: 0.2 + i * 0.02, y: 0.4 }),
      );
    }
    // And on the newest 8 peers of "/zh/products/ruum" (ruum-02..ruum-09)
    for (let i = 2; i < 10; i += 1) {
      clock += 5;
      engine.handleMessage(
        ruumSockets[i],
        JSON.stringify({ t: "move", x: 0.3 + i * 0.02, y: 0.6 }),
      );
    }

    const topHome = engine.getTopActiveSidsForRoute("/", 8);
    expect(topHome.size).toBe(8);
    for (let i = 4; i < 12; i += 1) {
      expect(topHome.has(`home-${String(i).padStart(2, "0")}`)).toBe(true);
    }

    const topRuum = engine.getTopActiveSidsForRoute("/zh/products/ruum", 8);
    expect(topRuum.size).toBe(8);
    for (let i = 2; i < 10; i += 1) {
      expect(topRuum.has(`ruum-${String(i).padStart(2, "0")}`)).toBe(true);
    }

    // Sparse route "/essays" (0 peers) backfills Top-8 with globally most recently active peers
    const topEssays = engine.getTopActiveSidsForRoute("/essays", 8);
    expect(topEssays.size).toBe(8);
    for (let i = 2; i < 10; i += 1) {
      expect(topEssays.has(`ruum-${String(i).padStart(2, "0")}`)).toBe(true);
    }

    // Clear outbound buffers and verify cross-route move fanout is strictly trimmed:
    // a move on "/zh/products/ruum" must NOT fan out to peers on "/" (since "/" already has 12 peers).
    for (const ws of [...homeSockets, ...ruumSockets, ...weeklySockets]) {
      ws.sent = [];
    }
    clock += 20;
    engine.handleMessage(ruumSockets[9], JSON.stringify({ t: "move", x: 0.77, y: 0.33 }));

    for (const ws of homeSockets) {
      expect(ws.parsedFrames().filter((f) => f.t === "move")).toHaveLength(0);
    }
    expect(ruumSockets[2].parsedFrames().some((f) => f.t === "move" && f.sid === "ruum-09")).toBe(
      true,
    );

    // A 31st peer joining on "/zh/products/ruum" receives onlineCount=31 and same-route peers first in welcome
    const joiner = new MockCursorSocket();
    engine.acceptSocket(joiner, { ipHash: "joiner-ip", sid: "joiner-01" });
    engine.handleMessage(
      joiner,
      JSON.stringify({ t: "hello", route: "/zh/products/ruum", section: "product-ruum" }),
    );
    const welcome = joiner.parsedFrames().find((f) => f.t === "welcome");
    expect(welcome).toBeDefined();
    if (welcome && welcome.t === "welcome") {
      expect(welcome.onlineCount).toBe(31);
      expect(welcome.peers.slice(0, 10).every((p) => p.route === "/zh/products/ruum")).toBe(true);
    }
  });
});

describe("PresenceWsClient View Transitions & silent degradation", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("cancels stale routeTimer on fast A -> B -> A navigation, stops moves when hidden, and degrades silently on close", () => {
    vi.useFakeTimers();

    const docListeners = new Map<string, Set<EventListener>>();
    const winListeners = new Map<string, Set<EventListener>>();
    const mockDocument = {
      visibilityState: "visible" as DocumentVisibilityState,
      querySelector: () => null,
      getElementById: () => null,
      addEventListener: (type: string, cb: EventListener) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)!.add(cb);
      },
    };
    const mockLocation = {
      protocol: "https:",
      host: "jsonlee12138.com",
      pathname: "/",
    };
    const mockWindow = {
      location: mockLocation,
      innerWidth: 1280,
      innerHeight: 720,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: (type: string, cb: EventListener) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type)!.add(cb);
      },
    };

    const createdSockets: MockBrowserWebSocket[] = [];
    class MockBrowserWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;

      readyState = MockBrowserWebSocket.CONNECTING;
      sent: string[] = [];
      private readonly listeners = new Map<string, Set<(event: unknown) => void>>();

      constructor(public readonly url: string) {
        createdSockets.push(this);
      }

      addEventListener(type: string, cb: (event: unknown) => void): void {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type)!.add(cb);
      }

      send(data: string): void {
        this.sent.push(data);
      }

      emit(type: string, event: unknown = {}): void {
        for (const cb of this.listeners.get(type) ?? []) {
          cb(event);
        }
      }
    }

    vi.stubGlobal("window", mockWindow);
    vi.stubGlobal("document", mockDocument);
    vi.stubGlobal("navigator", { userAgent: "Macintosh" });
    vi.stubGlobal("WebSocket", MockBrowserWebSocket);

    const client = new PresenceWsClient();
    client.start();
    expect(createdSockets).toHaveLength(1);

    const ws = createdSockets[0];
    ws.readyState = MockBrowserWebSocket.OPEN;
    ws.emit("open");
    ws.emit("message", {
      data: JSON.stringify({
        t: "welcome",
        self: {
          sid: "self1",
          style: 0,
          color: 0,
          name: "Mac · Quiet Owl #10",
          auth: false,
          route: "/",
          section: "home",
          x: 0.5,
          y: 0.5,
        },
        peers: [],
        onlineCount: 80,
      }),
    });

    ws.sent = [];

    // Fast A (/) -> B (/products) -> A (/) within 250ms debounce must NOT send stale /products
    mockLocation.pathname = "/products";
    for (const cb of docListeners.get("astro:page-load") ?? []) cb(new Event("astro:page-load"));

    vi.advanceTimersByTime(100);
    mockLocation.pathname = "/";
    for (const cb of docListeners.get("astro:page-load") ?? []) cb(new Event("astro:page-load"));

    vi.advanceTimersByTime(300);
    expect(ws.sent).toHaveLength(0);

    // Hidden tab stops move frames immediately
    mockDocument.visibilityState = "hidden";
    for (const cb of docListeners.get("visibilitychange") ?? []) {
      cb(new Event("visibilitychange"));
    }
    for (const cb of winListeners.get("pointermove") ?? []) {
      cb({ clientX: 400, clientY: 300 } as unknown as Event);
    }
    vi.advanceTimersByTime(100);
    expect(ws.sent).toHaveLength(0);

    // onlineCount stays accurate on join/leave even when peers > 64 (absent from peersMap)
    ws.emit("message", { data: JSON.stringify({ t: "leave", sid: "untracked-peer" }) });
    expect(client.getSnapshot().onlineCount).toBe(79);

    // Close degrades silently and schedules exponential backoff reconnect
    ws.readyState = MockBrowserWebSocket.CLOSED;
    ws.emit("close");
    expect(client.getSnapshot().status).toBe("degraded");
    expect(client.getSnapshot().onlineCount).toBe(0);

    vi.advanceTimersByTime(1_300);
    expect(createdSockets).toHaveLength(2);
  });
});
