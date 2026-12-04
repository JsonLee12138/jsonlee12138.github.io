import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AMBIENT_FADE_OUT_MS,
  AMBIENT_MAX_DWELL_MS,
  AMBIENT_MIN_DWELL_MS,
  AmbientCursorEngine,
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
  type PeerState,
} from "../src/components/cursors/ws-client";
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

  it("generates 5..6 desktop (3 mobile) cold-start cursors with unique (style, color), cubic Bézier arcs, 1.2s-3.8s pauses, and bilingual anchor labels", () => {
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

    expect(cursors.length).toBeGreaterThanOrEqual(5);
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

    // Advance deterministic clock through multiple move/dwell cycles and verify dwell bounds [1.2s, 3.8s]
    const observedDwells: number[] = [];
    for (let step = 0; step < 45; step += 1) {
      clock += 200;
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
        }
      }
    }
    expect(observedDwells.length).toBeGreaterThan(0);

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

  it("keeps CursorPanel onlineCount strictly honest (never inflated by ambient) and enforces pointer-events: none + z-30 + hidden suppression", () => {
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

    // CursorPanel strictly shows real onlineCount=1 (never 1+6=7)
    const panelHtml = renderToStaticMarkup(
      createElement(CursorPanel, {
        t: tZh,
        theme: "dark",
        status: client.getSnapshot().status,
        self: client.getSnapshot().self,
        pref: client.getSnapshot().pref,
        authUser: null,
        onlineCount: client.getSnapshot().onlineCount,
        currentRoute: "/",
        currentSection: "home",
        hiddenByUser: false,
        reducedMotion: false,
        onUpdatePref: () => {},
        onToggleHidden: () => {},
      }),
    );
    expect(panelHtml).toContain("1 人正在探索");
    expect(panelHtml).not.toContain("7 人正在探索");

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
});
