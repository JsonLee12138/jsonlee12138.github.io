import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AMBIENT_FADE_OUT_MS,
  AMBIENT_MAX_DWELL_MS,
  AMBIENT_MAX_MOVE_MS,
  AMBIENT_MIN_DWELL_MS,
  AMBIENT_MIN_MOVE_MS,
  AMBIENT_RETREAT_COOLDOWN_MS,
  AMBIENT_USER_AVOID_RADIUS,
  AMBIENT_USER_DIM_RADIUS,
  AMBIENT_USER_YIELD_RADIUS,
  AmbientCursorEngine,
  DESKTOP_AMBIENT_MAX,
  DESKTOP_AMBIENT_MIN,
  buildNaturalBezierSegment,
  collectPageCursorAnchors,
  evaluateCubicBezier,
  type AmbientAnchor,
} from "../src/components/cursors/ambient-engine";
import {
  CursorFrameCoordinator,
  CursorLayer,
  selectVisiblePeers,
} from "../src/components/cursors/CursorLayer";
import { CursorPanel, resolveSectionLabel } from "../src/components/cursors/CursorPanel";
import {
  CURSORS_HIDDEN_STORAGE_KEY,
  PresenceWsClient,
  getDisplayedExplorerCount,
  type PeerState,
} from "../src/components/cursors/ws-client";
import { OsStatusCluster } from "../src/components/os/OsStatusCluster";
import { pickNamespaceMessages } from "../src/i18n";
import { createIslandTranslator } from "../src/i18n/react";

function createSeededRandom(seed = 1337): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function makePeer(index: number, route: string, lastUpdatedAt: number): PeerState {
  return {
    sid: `real-${String(index).padStart(2, "0")}`,
    style: index % 8,
    color: index % 10,
    name: `Visitor ${index}`,
    auth: false,
    route,
    section: "home",
    x: 0.3,
    y: 0.4,
    lastUpdatedAt,
  };
}

describe("AmbientCursorEngine, cubic Bézier motion, and smooth real-peer yield", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("jsonlee.blog.presence.wsClient")];
  });

  it("caps 30 concurrent cross-route peers to <= 8 on desktop and <= 4 on mobile with same-route priority", () => {
    const peers: PeerState[] = [];
    for (let i = 0; i < 12; i += 1) {
      peers.push(makePeer(i, "/", 1_000 + i * 10));
    }
    for (let i = 12; i < 22; i += 1) {
      peers.push(makePeer(i, "/zh/products/ruum", 2_000 + i * 10));
    }
    for (let i = 22; i < 30; i += 1) {
      peers.push(makePeer(i, "/weekly/001", 3_000 + i * 10));
    }

    const desktop = selectVisiblePeers(peers, "/zh/products/ruum", false);
    const mobile = selectVisiblePeers(peers, "/zh/products/ruum", true);

    expect(desktop).toHaveLength(8);
    expect(mobile).toHaveLength(4);
    expect(desktop.every((p) => p.route === "/zh/products/ruum")).toBe(true);
    expect(mobile.every((p) => p.route === "/zh/products/ruum")).toBe(true);
    expect(desktop.map((p) => p.sid)).toEqual([
      "real-21",
      "real-20",
      "real-19",
      "real-18",
      "real-17",
      "real-16",
      "real-15",
      "real-14",
    ]);
    expect(mobile.map((p) => p.sid)).toEqual(["real-21", "real-20", "real-19", "real-18"]);
  });

  it("generates 3..6 desktop (3 mobile) cold-start cursors with unique (style, color), slow cubic Bézier arcs, human pauses, and bilingual anchor labels", () => {
    expect(DESKTOP_AMBIENT_MIN).toBe(3);
    expect(DESKTOP_AMBIENT_MAX).toBe(6);

    const sampledTargets = new Set<number>();
    for (const r of [0, 0.26, 0.52, 0.99]) {
      const sampleEngine = new AmbientCursorEngine({ random: () => r });
      sampledTargets.add(sampleEngine.targetDesktopCount);
    }
    expect(sampledTargets).toEqual(new Set([3, 4, 5, 6]));

    let clock = 10_000;
    const rng = createSeededRandom(42);
    const anchors: AmbientAnchor[] = [
      { section: "home-hero", bounds: { xMin: 0.1, xMax: 0.85, yMin: 0.12, yMax: 0.42 } },
      { section: "product-ruum", bounds: { xMin: 0.1, xMax: 0.48, yMin: 0.46, yMax: 0.78 } },
      { section: "home-products", bounds: { xMin: 0.52, xMax: 0.88, yMin: 0.46, yMax: 0.78 } },
    ];

    const engine = new AmbientCursorEngine({
      now: () => clock,
      random: rng,
      collectAnchors: () => anchors,
    });

    const selfPeer = { style: 0, color: 0 };
    const cursors = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: [],
      self: selfPeer,
    });

    expect(cursors.length).toBeGreaterThanOrEqual(3);
    expect(cursors.length).toBeLessThanOrEqual(6);

    const pairs = new Set(cursors.map((c) => `${c.style}:${c.color}`));
    expect(pairs.size).toBe(cursors.length);
    expect(pairs.has("0:0")).toBe(false);

    // Verify bilingual section labels resolve cleanly from anchor sections
    const tEn = createIslandTranslator(pickNamespaceMessages("en", "cursors"));
    const tZh = createIslandTranslator(pickNamespaceMessages("zh", "cursors"));
    for (const c of cursors) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(1);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThanOrEqual(1);
      expect(resolveSectionLabel(tEn, c.section, c.route)).not.toContain("cursors.");
      expect(resolveSectionLabel(tZh, c.section, c.route)).not.toContain("cursors.");
    }

    // Verify cubic Bézier segment control points are non-collinear (never straight-line)
    const seg = buildNaturalBezierSegment(
      { x: 0.15, y: 0.2 },
      { x: 0.75, y: 0.7 },
      createSeededRandom(9),
    );
    const mid = evaluateCubicBezier(seg, 0.5);
    const linearMid = { x: (0.15 + 0.75) / 2, y: (0.2 + 0.7) / 2 };
    const deviation = Math.hypot(mid.x - linearMid.x, mid.y - linearMid.y);
    expect(deviation).toBeGreaterThan(0.01);

    // Advance deterministic clock through multiple move/dwell cycles and verify human dwell & move bounds
    const observedDwells: number[] = [];
    const observedMoves: number[] = [];
    for (let step = 0; step < 90; step += 1) {
      clock += 250;
      const snap = engine.tick(clock);
      for (const c of snap) {
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x).toBeLessThanOrEqual(1);
        expect(c.y).toBeGreaterThanOrEqual(0);
        expect(c.y).toBeLessThanOrEqual(1);
        if (c.phase === "dwelling") {
          observedDwells.push(c.phaseDurationMs);
          expect(c.phaseDurationMs).toBeGreaterThanOrEqual(AMBIENT_MIN_DWELL_MS);
          expect(c.phaseDurationMs).toBeLessThanOrEqual(AMBIENT_MAX_DWELL_MS);
        } else {
          observedMoves.push(c.phaseDurationMs);
          expect(c.phaseDurationMs).toBeGreaterThanOrEqual(AMBIENT_MIN_MOVE_MS);
          expect(c.phaseDurationMs).toBeLessThanOrEqual(AMBIENT_MAX_MOVE_MS);
        }
      }
    }
    expect(observedDwells.length).toBeGreaterThan(0);
    expect(observedMoves.length).toBeGreaterThan(0);

    // Mobile viewport spawns 3 ambient cursors
    const mobileEngine = new AmbientCursorEngine({
      now: () => clock,
      random: createSeededRandom(7),
      collectAnchors: () => anchors,
    });
    const mobileCursors = mobileEngine.syncContext({
      route: "/",
      isMobile: true,
      suppressed: false,
      realPeers: [],
    });
    expect(mobileCursors).toHaveLength(3);
  });

  it("collects real [data-cursor-section] DOM anchors and falls back safely to #main-content bounds", () => {
    vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 720 });
    vi.stubGlobal("document", {
      getElementById: (id: string) =>
        id === "main-content"
          ? { getBoundingClientRect: () => ({ left: 128, width: 1024, top: 64, height: 656 }) }
          : null,
      querySelectorAll: () => [
        {
          dataset: { cursorSection: "product-ruum" },
          getBoundingClientRect: () => ({
            left: 160,
            right: 600,
            top: 120,
            bottom: 360,
            width: 440,
            height: 240,
          }),
        },
        {
          // Offscreen below fold -> ignored
          dataset: { cursorSection: "home-pillars" },
          getBoundingClientRect: () => ({
            left: 160,
            right: 600,
            top: 900,
            bottom: 1100,
            width: 440,
            height: 200,
          }),
        },
      ],
    });

    const anchors = collectPageCursorAnchors("/");
    expect(anchors).toHaveLength(1);
    expect(anchors[0]!.section).toBe("product-ruum");
    expect(anchors[0]!.bounds.xMin).toBeGreaterThanOrEqual(0.04);
    expect(anchors[0]!.bounds.xMax).toBeLessThanOrEqual(0.95);
    expect(anchors[0]!.bounds.yMin).toBeGreaterThanOrEqual(0.09);
    expect(anchors[0]!.bounds.yMax).toBeLessThanOrEqual(0.87);

    // Fallback when no [data-cursor-section] anchors are visible
    vi.stubGlobal("document", {
      getElementById: () => null,
      querySelectorAll: () => [],
    });
    const fallback = collectPageCursorAnchors("/zh/weekly");
    expect(fallback).toHaveLength(1);
    expect(fallback[0]!.section).toBe("weekly");
  });

  it("fades out excess ambient cursors over 400ms on 0 -> 3 -> 6 real peer joins and replenishes on leave without colliding on (style, color)", () => {
    let clock = 1_000;
    const engine = new AmbientCursorEngine({
      now: () => clock,
      random: createSeededRandom(123),
      desktopTargetCount: 6,
      collectAnchors: () => [
        { section: "home-hero", bounds: { xMin: 0.1, xMax: 0.9, yMin: 0.15, yMax: 0.8 } },
      ],
    });

    // 0 real peers -> 6 active ambient cursors
    let state = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: [],
    });
    expect(state).toHaveLength(6);
    expect(state.every((c) => !c.fadingOut && c.opacity === 1)).toBe(true);

    // 3 real peers join (0 -> 3): 3 remain active, 3 enter 400ms fade-out
    const threeReal = [makePeer(0, "/", clock), makePeer(1, "/", clock), makePeer(2, "/", clock)];
    state = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: threeReal,
    });
    expect(state.filter((c) => !c.fadingOut)).toHaveLength(3);
    expect(state.filter((c) => c.fadingOut)).toHaveLength(3);

    // Halfway through 400ms fade-out -> opacity is 0.5
    clock += AMBIENT_FADE_OUT_MS / 2;
    state = engine.tick(clock);
    expect(state.filter((c) => !c.fadingOut)).toHaveLength(3);
    const fadingAtHalf = state.filter((c) => c.fadingOut);
    expect(fadingAtHalf).toHaveLength(3);
    for (const c of fadingAtHalf) {
      expect(c.opacity).toBeCloseTo(0.5, 4);
    }

    // At 400ms -> excess 3 ambient cursors are cleanly unmounted
    clock += AMBIENT_FADE_OUT_MS / 2;
    state = engine.tick(clock);
    expect(state).toHaveLength(3);
    expect(state.every((c) => !c.fadingOut)).toBe(true);

    // 3 more real peers join (3 -> 6): remaining 3 ambient cursors fade out over 400ms
    const sixReal = [
      ...threeReal,
      makePeer(3, "/", clock),
      makePeer(4, "/", clock),
      makePeer(5, "/", clock),
    ];
    state = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: sixReal,
    });
    expect(state.filter((c) => !c.fadingOut)).toHaveLength(0);
    expect(state.filter((c) => c.fadingOut)).toHaveLength(3);

    clock += AMBIENT_FADE_OUT_MS;
    state = engine.tick(clock);
    expect(state).toHaveLength(0);

    // 4 real peers leave (6 -> 2): replenishes back to 4 ambient + 2 real = 6 total with unique (style, color)
    const twoReal = sixReal.slice(0, 2);
    state = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: twoReal,
    });
    expect(state).toHaveLength(4);
    const combinedPairs = new Set([
      ...twoReal.map((p) => `${p.style}:${p.color}`),
      ...state.map((c) => `${c.style}:${c.color}`),
    ]);
    expect(combinedPairs.size).toBe(6);
  });

  it("stops requestAnimationFrame (0 ticks) and hides all cursors on hidden, reduced-motion, or visibility hidden", () => {
    let clock = 5_000;
    let nextRafId = 1;
    const rafQueue = new Map<number, (t: number) => void>();
    const cancelledIds: number[] = [];
    let rafScheduleCount = 0;
    let visibleAmbient: unknown[] = [];

    const coordinator = new CursorFrameCoordinator({
      ambientOptions: {
        random: createSeededRandom(99),
        desktopTargetCount: 5,
        collectAnchors: () => [
          { section: "home-hero", bounds: { xMin: 0.1, xMax: 0.9, yMin: 0.15, yMax: 0.85 } },
        ],
      },
      now: () => clock,
      requestFrame: (cb) => {
        rafScheduleCount += 1;
        const id = nextRafId;
        nextRafId += 1;
        rafQueue.set(id, cb);
        return id;
      },
      cancelFrame: (id) => {
        cancelledIds.push(id);
        rafQueue.delete(id);
      },
      onTransform: () => {},
      onAmbientStructureChange: (cursors) => {
        visibleAmbient = cursors;
      },
    });

    const bounds = { left: 0, width: 1280, height: 720 };
    const peer = makePeer(0, "/", clock);

    // Active state schedules rAF and shows ambient cursors
    coordinator.sync({
      visiblePeers: [peer],
      realPeers: [peer],
      self: null,
      route: "/",
      isMobile: false,
      hiddenOrReduced: false,
      pageHidden: false,
      bounds,
    });
    expect(visibleAmbient).toHaveLength(4);
    expect(coordinator.isAnimationActive).toBe(true);
    expect(rafQueue.size).toBe(1);

    // 1. Visibility hidden -> immediately cancels rAF, hides cursors (0), and 0 ticks occur
    coordinator.sync({
      visiblePeers: [],
      realPeers: [peer],
      self: null,
      route: "/",
      isMobile: false,
      hiddenOrReduced: false,
      pageHidden: true,
      bounds,
    });
    expect(visibleAmbient).toHaveLength(0);
    expect(coordinator.isAnimationActive).toBe(false);
    expect(rafQueue.size).toBe(0);
    expect(cancelledIds.length).toBeGreaterThanOrEqual(1);

    const countBeforeHiddenTicks = rafScheduleCount;
    clock += 5_000;
    coordinator.step(clock);
    expect(rafScheduleCount).toBe(countBeforeHiddenTicks);
    expect(rafQueue.size).toBe(0);

    // Returning to visible resumes seamlessly
    coordinator.sync({
      visiblePeers: [peer],
      realPeers: [peer],
      self: null,
      route: "/",
      isMobile: false,
      hiddenOrReduced: false,
      pageHidden: false,
      bounds,
    });
    expect(visibleAmbient).toHaveLength(4);
    expect(coordinator.isAnimationActive).toBe(true);

    // 2. blog:cursors:hidden = "1" or prefers-reduced-motion: reduce -> clears cursors and stops rAF with 0 ticks
    coordinator.sync({
      visiblePeers: [],
      realPeers: [peer],
      self: null,
      route: "/",
      isMobile: false,
      hiddenOrReduced: true,
      pageHidden: false,
      bounds,
    });
    expect(visibleAmbient).toHaveLength(0);
    expect(coordinator.isAnimationActive).toBe(false);
    expect(rafQueue.size).toBe(0);

    const countBeforeSuppressedTicks = rafScheduleCount;
    coordinator.onPeerMove(peer.sid, 0.9, 0.9);
    coordinator.step(clock + 100);
    expect(rafScheduleCount).toBe(countBeforeSuppressedTicks);
    expect(rafQueue.size).toBe(0);

    // Re-enabling restarts smoothly
    coordinator.sync({
      visiblePeers: [peer],
      realPeers: [peer],
      self: null,
      route: "/",
      isMobile: false,
      hiddenOrReduced: false,
      pageHidden: false,
      bounds,
    });
    expect(visibleAmbient).toHaveLength(4);
    expect(coordinator.isAnimationActive).toBe(true);
  });

  it("includes active ambient cursors in displayed explorer count without inflating raw onlineCount or waking DO, and enforces pointer-events: none + z-30 + hidden suppression", () => {
    const store = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k) => store.get(k) ?? null,
      key: (i) => Array.from(store.keys())[i] ?? null,
      removeItem: (k) => {
        store.delete(k);
      },
      setItem: (k, v) => {
        store.set(k, String(v));
      },
    };

    const listeners = new Map<string, Set<(event: unknown) => void>>();
    const createdSockets: MockWs[] = [];
    class MockWs {
      static OPEN = 1;
      readyState = 1;
      sent: string[] = [];
      constructor() {
        createdSockets.push(this);
      }
      addEventListener(type: string, cb: (event: unknown) => void) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(cb);
      }
      send(data: string) {
        this.sent.push(data);
      }
    }

    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("WebSocket", MockWs);
    vi.stubGlobal("navigator", { userAgent: "Macintosh" });
    vi.stubGlobal("window", {
      location: { protocol: "https:", host: "jsonlee12138.com", pathname: "/" },
      innerWidth: 1280,
      innerHeight: 720,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      documentElement: { lang: "zh-CN", dataset: { theme: "dark" } },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    const client = new PresenceWsClient();
    const globalSym = Symbol.for("jsonlee.blog.presence.wsClient");
    (globalThis as Record<symbol, unknown>)[globalSym] = client;
    client.start();

    for (const cb of listeners.get("open") ?? []) cb({});
    for (const cb of listeners.get("message") ?? []) {
      cb({
        data: JSON.stringify({
          t: "welcome",
          self: {
            sid: "self-solo",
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
          onlineCount: 1,
        }),
      });
    }

    const messagesByLocale = {
      en: pickNamespaceMessages("en", "cursors"),
      zh: pickNamespaceMessages("zh", "cursors"),
    };
    const tZh = createIslandTranslator(messagesByLocale.zh);

    // Run ambient engine alongside solo client: zero WebSocket frames emitted (no DO wakeup)
    const ws = createdSockets[0]!;
    const sentBeforeAmbient = ws.sent.length;
    const engine = new AmbientCursorEngine({
      random: createSeededRandom(55),
      desktopTargetCount: 6,
      collectAnchors: () => [
        { section: "home-hero", bounds: { xMin: 0.1, xMax: 0.9, yMin: 0.15, yMax: 0.85 } },
      ],
    });
    const ambient = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: client.getSnapshot().peers,
      self: client.getSnapshot().self,
    });
    engine.tick(Date.now() + 500);
    expect(ambient).toHaveLength(6);
    expect(ws.sent.length).toBe(sentBeforeAmbient);
    expect(createdSockets).toHaveLength(1);
    expect(client.getSnapshot().onlineCount).toBe(1);

    // Syncing active ambient count updates displayed count consistently without mutating raw onlineCount or peers
    const peersRefBefore = client.getSnapshot().peers;
    client.setAmbientCount(4);
    expect(client.getSnapshot().peers).toBe(peersRefBefore);
    expect(client.getSnapshot().onlineCount).toBe(1);
    expect(ws.sent.length).toBe(sentBeforeAmbient);

    const displayedCount = getDisplayedExplorerCount(client.getSnapshot());
    expect(displayedCount).toBe(5);
    expect(getDisplayedExplorerCount({ status: "degraded", onlineCount: 0, ambientCount: 4 })).toBe(
      5,
    );
    expect(getDisplayedExplorerCount({ status: "degraded", onlineCount: 0, ambientCount: 0 })).toBe(
      0,
    );

    const panelHtml = renderToStaticMarkup(
      createElement(CursorPanel, {
        t: tZh,
        theme: "dark",
        status: client.getSnapshot().status,
        self: client.getSnapshot().self,
        pref: client.getSnapshot().pref,
        authUser: null,
        onlineCount: displayedCount,
        hasVisibleAmbient: true,
        currentRoute: "/",
        currentSection: "home",
        hiddenByUser: false,
        reducedMotion: false,
        onUpdatePref: () => {},
        onToggleHidden: () => {},
      }),
    );
    expect(panelHtml).toContain("5 人正在探索");

    const statusClusterMessages = {
      ...pickNamespaceMessages("zh", "common"),
      ...messagesByLocale.zh,
    };
    const statusClusterHtml = renderToStaticMarkup(
      createElement(OsStatusCluster, { messages: statusClusterMessages, desktopMode: true }),
    );
    expect(statusClusterHtml).toContain('data-online-count="0"');

    // CursorLayer enforces pointer-events: none + z-30 and suppresses hidden peers when blog:cursors:hidden = "1"
    const ssrHtml = renderToStaticMarkup(
      createElement(CursorLayer, { messagesByLocale, initialLocale: "zh" }),
    );
    expect(ssrHtml).toContain('data-online-count="0"');
    expect(ssrHtml).toContain("pointer-events-none fixed inset-0 z-30");

    storage.setItem(CURSORS_HIDDEN_STORAGE_KEY, "1");
    client.setHidden(true);
    expect(client.getSnapshot().hidden).toBe(true);
    const hiddenHtml = renderToStaticMarkup(
      createElement(CursorLayer, { messagesByLocale, initialLocale: "zh" }),
    );
    expect(hiddenHtml).not.toContain("data-cursor-peer=");
  });

  it("avoids userPointer in waypoints/curves, yields smoothly without teleporting, enforces cooldown, and dims when very close", () => {
    let clock = 20_000;
    const avoidPoint = { x: 0.45, y: 0.45 };
    const bentSeg = buildNaturalBezierSegment(
      { x: 0.25, y: 0.45 },
      { x: 0.65, y: 0.45 },
      createSeededRandom(3),
      avoidPoint,
    );
    const minDistAlongCurve = Math.min(
      ...[0.25, 0.5, 0.75].map((t) => {
        const pt = evaluateCubicBezier(bentSeg, t);
        return Math.hypot(pt.x - avoidPoint.x, pt.y - avoidPoint.y);
      }),
    );
    expect(minDistAlongCurve).toBeGreaterThan(0.05);

    const anchors: AmbientAnchor[] = [
      { section: "home-hero", bounds: { xMin: 0.08, xMax: 0.25, yMin: 0.14, yMax: 0.3 } },
      { section: "product-ruum", bounds: { xMin: 0.72, xMax: 0.9, yMin: 0.65, yMax: 0.84 } },
    ];
    const engine = new AmbientCursorEngine({
      now: () => clock,
      random: createSeededRandom(11),
      desktopTargetCount: 5,
      collectAnchors: () => anchors,
    });

    const initial = engine.syncContext({
      route: "/",
      isMobile: false,
      suppressed: false,
      realPeers: [],
    });
    const dwellingTarget = initial.find((c) => c.phase === "dwelling") ?? initial[0]!;
    const prevX = dwellingTarget.x;
    const prevY = dwellingTarget.y;

    // Move user pointer directly onto the dwelling cursor
    engine.setUserPointer({ x: prevX, y: prevY });
    const afterImmediate = engine.tick(clock);
    const retreating = afterImmediate.find((c) => c.sid === dwellingTarget.sid)!;

    // Starts smooth retreat moving phase from exact current coords (zero teleport)
    expect(retreating.phase).toBe("moving");
    expect(retreating.x).toBeCloseTo(prevX, 5);
    expect(retreating.y).toBeCloseTo(prevY, 5);
    // Softens opacity immediately while inside AMBIENT_USER_DIM_RADIUS
    expect(retreating.opacity).toBeLessThan(0.5);
    expect(retreating.opacity).toBeGreaterThanOrEqual(0.25);

    // Retreat target lies away from user pointer
    const targetClearance = Math.hypot(
      retreating.segment.p3.x - prevX,
      retreating.segment.p3.y - prevY,
    );
    expect(targetClearance).toBeGreaterThanOrEqual(AMBIENT_USER_AVOID_RADIUS);

    // Within cooldown window, moving pointer slightly stays on same retreat curve without resetting phaseStartedAt
    const startedAt = retreating.phaseStartedAt;
    clock += Math.min(200, AMBIENT_RETREAT_COOLDOWN_MS - 100);
    const midCursor = engine.tick(clock).find((c) => c.sid === dwellingTarget.sid)!;
    expect(midCursor.phaseStartedAt).toBe(startedAt);

    // After finishing the retreat move, cursor ends up outside yield & dim radii at full opacity
    clock = startedAt + retreating.phaseDurationMs + 100;
    const settled = engine.tick(clock).find((c) => c.sid === dwellingTarget.sid)!;
    const finalDist = Math.hypot(settled.x - prevX, settled.y - prevY);
    expect(finalDist).toBeGreaterThanOrEqual(AMBIENT_USER_YIELD_RADIUS);
    expect(finalDist).toBeGreaterThanOrEqual(AMBIENT_USER_DIM_RADIUS);
    expect(settled.opacity).toBe(1);
  });
});

function createMinimalDomHarness(options?: {
  innerWidth?: number;
  reducedMotion?: boolean;
  visibilityState?: DocumentVisibilityState;
  hiddenFlag?: string;
}) {
  class MiniNode {
    nodeType: number;
    parentNode: MiniNode | null = null;
    childNodes: MiniNode[] = [];
    ownerDocument: MiniDocument;
    constructor(nodeType: number, ownerDocument: MiniDocument) {
      this.nodeType = nodeType;
      this.ownerDocument = ownerDocument;
    }
    get nodeName(): string {
      return "#node";
    }
    appendChild(child: MiniNode): MiniNode {
      if (child.parentNode) {
        child.parentNode.removeChild(child);
      }
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child: MiniNode, ref: MiniNode | null): MiniNode {
      if (!ref) {
        return this.appendChild(child);
      }
      if (child.parentNode) {
        child.parentNode.removeChild(child);
      }
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      if (idx === -1) {
        this.childNodes.push(child);
      } else {
        this.childNodes.splice(idx, 0, child);
      }
      return child;
    }
    removeChild(child: MiniNode): MiniNode {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
      }
      child.parentNode = null;
      return child;
    }
  }

  class MiniText extends MiniNode {
    nodeValue: string;
    constructor(text: string, ownerDocument: MiniDocument) {
      super(3, ownerDocument);
      this.nodeValue = text;
    }
  }

  class MiniElement extends MiniNode {
    tagName: string;
    namespaceURI: string;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    dataset: Record<string, string> = {};
    className = "";
    private listeners = new Map<string, Set<EventListener>>();

    constructor(tagName: string, ownerDocument: MiniDocument, ns = "http://www.w3.org/1999/xhtml") {
      super(1, ownerDocument);
      this.tagName = tagName.toUpperCase();
      this.namespaceURI = ns;
    }
    get localName(): string {
      return this.tagName.toLowerCase();
    }
    override get nodeName(): string {
      return this.tagName;
    }
    setAttribute(name: string, value: string): void {
      const str = String(value);
      this.attributes.set(name, str);
      if (name === "class") {
        this.className = str;
      }
      if (name.startsWith("data-")) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }
    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }
    removeAttribute(name: string): void {
      this.attributes.delete(name);
    }
    addEventListener(type: string, cb: EventListener): void {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(cb);
    }
    removeEventListener(type: string, cb: EventListener): void {
      this.listeners.get(type)?.delete(cb);
    }
    focus(): void {}
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 375, bottom: 600, width: 375, height: 600 };
    }
    findAll(predicate: (el: MiniElement) => boolean): MiniElement[] {
      const found: MiniElement[] = [];
      const walk = (node: MiniNode) => {
        if (node instanceof MiniElement) {
          if (predicate(node)) {
            found.push(node);
          }
          for (const child of node.childNodes) {
            walk(child);
          }
        }
      };
      walk(this);
      return found;
    }
  }

  class MiniDocument {
    nodeType = 9;
    visibilityState: DocumentVisibilityState = options?.visibilityState ?? "visible";
    documentElement: MiniElement;
    body: MiniElement;
    activeElement: MiniElement | null = null;
    defaultView: unknown = null;
    private docListeners = new Map<string, Set<EventListener>>();

    constructor() {
      this.documentElement = new MiniElement("html", this);
      this.documentElement.setAttribute("lang", "en");
      this.documentElement.dataset.theme = "dark";
      this.body = new MiniElement("body", this);
    }
    createElement(tag: string): MiniElement {
      return new MiniElement(tag, this);
    }
    createElementNS(ns: string, tag: string): MiniElement {
      return new MiniElement(tag, this, ns);
    }
    createTextNode(text: string): MiniText {
      return new MiniText(text, this);
    }
    createComment(): MiniNode {
      return new MiniNode(8, this);
    }
    querySelector(): MiniElement | null {
      return null;
    }
    querySelectorAll(): MiniElement[] {
      return [];
    }
    getElementById(): MiniElement | null {
      return null;
    }
    addEventListener(type: string, cb: EventListener): void {
      if (!this.docListeners.has(type)) this.docListeners.set(type, new Set());
      this.docListeners.get(type)!.add(cb);
    }
    removeEventListener(type: string, cb: EventListener): void {
      this.docListeners.get(type)?.delete(cb);
    }
    emit(type: string): void {
      for (const cb of this.docListeners.get(type) ?? []) {
        cb({ type } as Event);
      }
    }
  }

  const store = new Map<string, string>();
  if (options?.hiddenFlag) {
    store.set(CURSORS_HIDDEN_STORAGE_KEY, options.hiddenFlag);
  }
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (i) => Array.from(store.keys())[i] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, String(v));
    },
  };

  const doc = new MiniDocument();
  const container = doc.createElement("div");
  let rafId = 1;
  let rafCount = 0;
  const rafCallbacks = new Map<number, (t: number) => void>();
  const socketListeners = new Map<string, Set<(event: unknown) => void>>();

  class MockWs {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    readyState = MockWs.OPEN;
    sent: string[] = [];
    addEventListener(type: string, cb: (event: unknown) => void) {
      if (!socketListeners.has(type)) socketListeners.set(type, new Set());
      socketListeners.get(type)!.add(cb);
    }
    send(data: string) {
      this.sent.push(data);
    }
  }

  const win = {
    location: { protocol: "https:", host: "jsonlee12138.com", pathname: "/" },
    innerWidth: options?.innerWidth ?? 1280,
    innerHeight: 720,
    document: doc,
    HTMLIFrameElement: class HTMLIFrameElement {},
    matchMedia: (query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? Boolean(options?.reducedMotion) : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    requestAnimationFrame: (cb: (t: number) => void) => {
      rafCount += 1;
      const id = rafId;
      rafId += 1;
      rafCallbacks.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => {
      rafCallbacks.delete(id);
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  doc.defaultView = win;

  class FakeMutationObserver {
    observe() {}
    disconnect() {}
  }

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { userAgent: "Macintosh" });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("WebSocket", MockWs);
  vi.stubGlobal("MutationObserver", FakeMutationObserver);
  vi.stubGlobal("Node", MiniNode);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("HTMLElement", MiniElement);

  const client = new PresenceWsClient();
  (globalThis as Record<symbol, unknown>)[Symbol.for("jsonlee.blog.presence.wsClient")] = client;

  return {
    doc,
    container,
    client,
    socketListeners,
    rafCallbacks,
    getRafCount: () => rafCount,
    emitWsOpenAndWelcome: (peers: PeerState[] = []) => {
      for (const cb of socketListeners.get("open") ?? []) cb({});
      for (const cb of socketListeners.get("message") ?? []) {
        cb({
          data: JSON.stringify({
            t: "welcome",
            self: {
              sid: "self-mount",
              style: 0,
              color: 0,
              name: "Mac · Quiet Owl #10",
              auth: false,
              route: "/",
              section: "home",
              x: 0.5,
              y: 0.5,
            },
            peers,
            onlineCount: peers.length + 1,
          }),
        });
      }
    },
    getPeerNodes: () => container.findAll((el) => el.getAttribute("data-cursor-peer") !== null),
  };
}

describe("CursorLayer real client mount & re-render regression guards", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("jsonlee.blog.presence.wsClient")];
  });

  it("never spawns desktop-count cursors on mobile first mount and keeps 0 rAF / 0 cursors when hidden, reduced-motion, or background tab", () => {
    const messagesByLocale = {
      en: pickNamespaceMessages("en", "cursors"),
      zh: pickNamespaceMessages("zh", "cursors"),
    };

    // 1. Mobile viewport (< 768px): first sync spawns strictly 3 ambient cursors (never 5..6 desktop flash)
    const mobileEnv = createMinimalDomHarness({ innerWidth: 375 });
    const mobileRoot = createRoot(mobileEnv.container as unknown as Element);
    act(() => {
      mobileRoot.render(createElement(CursorLayer, { messagesByLocale, initialLocale: "en" }));
    });
    expect(mobileEnv.getPeerNodes()).toHaveLength(0);

    act(() => {
      mobileEnv.emitWsOpenAndWelcome([]);
    });
    const mobileCursors = mobileEnv.getPeerNodes();
    expect(mobileCursors).toHaveLength(3);
    expect(mobileCursors.every((el) => el.getAttribute("data-ambient-fading") !== "true")).toBe(
      true,
    );
    act(() => {
      mobileRoot.unmount();
    });

    // 2. Suppression cases: reducedMotion, blog:cursors:hidden = "1", background tab -> 0 cursors & 0 rAF calls
    for (const suppressedCase of [
      { reducedMotion: true },
      { hiddenFlag: "1" },
      { visibilityState: "hidden" as DocumentVisibilityState },
    ]) {
      vi.unstubAllGlobals();
      delete (globalThis as Record<symbol, unknown>)[Symbol.for("jsonlee.blog.presence.wsClient")];

      const env = createMinimalDomHarness(suppressedCase);
      const root = createRoot(env.container as unknown as Element);
      act(() => {
        root.render(createElement(CursorLayer, { messagesByLocale, initialLocale: "en" }));
      });
      act(() => {
        env.emitWsOpenAndWelcome([]);
      });
      expect(env.getPeerNodes()).toHaveLength(0);
      expect(env.getRafCount()).toBe(0);
      act(() => {
        root.unmount();
      });
    }
  });

  it("preserves live ambient transform & fading opacity across re-renders and survives initialLocale prop updates", () => {
    vi.useFakeTimers();
    const messagesByLocale = {
      en: pickNamespaceMessages("en", "cursors"),
      zh: pickNamespaceMessages("zh", "cursors"),
    };

    const env = createMinimalDomHarness({ innerWidth: 1280 });
    const root = createRoot(env.container as unknown as Element);

    act(() => {
      root.render(createElement(CursorLayer, { messagesByLocale, initialLocale: "en" }));
    });
    act(() => {
      env.emitWsOpenAndWelcome([]);
    });

    const initialNodes = env.getPeerNodes();
    expect(initialNodes.length).toBeGreaterThanOrEqual(3);
    expect(initialNodes.length).toBeLessThanOrEqual(6);

    const layerEl = env.container.findAll(
      (el) => el.getAttribute("data-cursor-layer") === "true",
    )[0];
    expect(layerEl?.getAttribute("data-online-count")).toBe(String(1 + initialNodes.length));

    // Advance one rAF step at +160ms so ambient cursors move from their spawn point
    vi.advanceTimersByTime(160);
    const rafEntries = Array.from(env.rafCallbacks.entries());
    expect(rafEntries.length).toBe(1);
    const [firstId, firstCb] = rafEntries[0]!;
    env.rafCallbacks.delete(firstId);
    act(() => {
      firstCb(performance.now());
    });

    const firstSid = initialNodes[0]!.getAttribute("data-cursor-peer")!;
    const transformAfterMove = initialNodes[0]!.style.transform;

    // Trigger React re-render via initialLocale change (must NOT destroy coordinator or reset transform!)
    act(() => {
      root.render(createElement(CursorLayer, { messagesByLocale, initialLocale: "zh" }));
    });
    const nodesAfterLocale = env.getPeerNodes();
    const matchingNode = nodesAfterLocale.find(
      (el) => el.getAttribute("data-cursor-peer") === firstSid,
    );
    expect(matchingNode).toBeDefined();
    expect(matchingNode!.style.transform).toBe(transformAfterMove);
    expect(env.rafCallbacks.size).toBeGreaterThan(0);

    // Trigger fade-out of an ambient cursor by adding 3 real peers, advance 200ms (opacity ~ 0.5),
    // then force another React re-render and verify opacity is NOT reset back to 1
    for (let i = 0; i < 3; i += 1) {
      act(() => {
        for (const cb of env.socketListeners.get("message") ?? []) {
          cb({
            data: JSON.stringify({
              t: "join",
              peer: {
                sid: `real-join-${i}`,
                style: i + 1,
                color: i + 1,
                name: `Real ${i}`,
                auth: false,
                route: "/",
                section: "home",
                x: 0.2,
                y: 0.2,
              },
            }),
          });
        }
      });
    }

    const fadingNode = env
      .getPeerNodes()
      .find((el) => el.getAttribute("data-ambient-fading") === "true");
    expect(fadingNode).toBeDefined();
    const fadingSid = fadingNode!.getAttribute("data-cursor-peer")!;

    vi.advanceTimersByTime(200);
    const stepEntry = Array.from(env.rafCallbacks.entries())[0]!;
    env.rafCallbacks.delete(stepEntry[0]);
    act(() => {
      stepEntry[1](performance.now());
    });

    const opacityBeforeRerender = Number(
      env.getPeerNodes().find((el) => el.getAttribute("data-cursor-peer") === fadingSid)!.style
        .opacity,
    );
    expect(opacityBeforeRerender).toBeLessThan(0.95);
    expect(opacityBeforeRerender).toBeGreaterThan(0.05);

    // Force re-render -> inline ref must keep live fading opacity (never revert to 1)
    act(() => {
      root.render(createElement(CursorLayer, { messagesByLocale, initialLocale: "en" }));
    });
    const opacityAfterRerender = Number(
      env.getPeerNodes().find((el) => el.getAttribute("data-cursor-peer") === fadingSid)!.style
        .opacity,
    );
    expect(opacityAfterRerender).toBeCloseTo(opacityBeforeRerender, 3);

    act(() => {
      root.unmount();
    });
  });
});
