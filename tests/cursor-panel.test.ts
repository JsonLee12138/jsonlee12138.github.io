import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CursorLayer, selectVisiblePeers } from "../src/components/cursors/CursorLayer";
import {
  CURSOR_PANEL_TOGGLE_EVENT,
  CursorGlyph,
  CursorPanel,
  getColorLabel,
  getStyleLabel,
  resolveSectionLabel,
} from "../src/components/cursors/CursorPanel";
import {
  AUTH_ME_ENDPOINT,
  CURSORS_HIDDEN_STORAGE_KEY,
  CURSORS_PREF_STORAGE_KEY,
  PresenceWsClient,
  extractWeeklyIssue,
  getPresenceClient,
  probeOptionalAuthUser,
  readHiddenPreference,
  readStoredPref,
  resolveCursorSectionKind,
  resolveLocaleFromDocument,
  writeHiddenPreference,
  writeStoredPref,
} from "../src/components/cursors/ws-client";
import { pickNamespaceMessages } from "../src/i18n";
import { createIslandTranslator } from "../src/i18n/react";
import { CURSOR_COLOR_COUNT, CURSOR_STYLE_COUNT } from "../src/lib/presence/protocol";
import enCursors from "../src/locales/en/cursors.json";
import zhCursors from "../src/locales/zh/cursors.json";

const root = resolve(import.meta.dirname, "..");

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function setupMockBrowserEnv(options?: {
  pathname?: string;
  lang?: string;
  theme?: "dark" | "light";
  sectionAttr?: string | null;
  storage?: Storage;
  fetchImpl?: typeof fetch;
}) {
  const docListeners = new Map<string, Set<EventListener>>();
  const winListeners = new Map<string, Set<EventListener>>();
  const storage = options?.storage ?? createMemoryStorage();

  const mockDocument = {
    visibilityState: "visible" as DocumentVisibilityState,
    documentElement: {
      lang: options?.lang ?? "en",
      dataset: { theme: options?.theme ?? "dark" } as Record<string, string | undefined>,
    },
    querySelector: (selector: string) => {
      if (selector === "[data-cursor-section]" && options?.sectionAttr) {
        return { dataset: { cursorSection: options.sectionAttr } };
      }
      return null;
    },
    getElementById: () => null,
    addEventListener: (type: string, cb: EventListener) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(cb);
    },
    removeEventListener: (type: string, cb: EventListener) => {
      docListeners.get(type)?.delete(cb);
    },
  };

  const mockLocation = {
    protocol: "https:",
    host: "jsonlee12138.com",
    pathname: options?.pathname ?? "/",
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
    removeEventListener: (type: string, cb: EventListener) => {
      winListeners.get(type)?.delete(cb);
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
  vi.stubGlobal("navigator", { userAgent: "Macintosh; Intel Mac OS X 14_5" });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("WebSocket", MockBrowserWebSocket);
  if (options?.fetchImpl) {
    vi.stubGlobal("fetch", options.fetchImpl);
  }

  return {
    storage,
    mockDocument,
    mockLocation,
    docListeners,
    winListeners,
    createdSockets,
    MockBrowserWebSocket,
  };
}

describe("Cursor panel i18n, section labels, and 8 cursor glyphs", () => {
  it("keeps en and zh cursors locale keys in parity and exposes bilingual section labels", () => {
    expect(collectLeafKeys(enCursors)).toEqual(collectLeafKeys(zhCursors));

    const tEn = createIslandTranslator(pickNamespaceMessages("en", "cursors"));
    const tZh = createIslandTranslator(pickNamespaceMessages("zh", "cursors"));

    expect(resolveCursorSectionKind("product-ruum", "/products/ruum")).toBe("product-ruum");
    expect(resolveCursorSectionKind("home", "/products/tuulik")).toBe("product-tuulik");
    expect(resolveCursorSectionKind("product-lernstoff", "/zh/products/lernstoff")).toBe(
      "product-lernstoff",
    );
    expect(resolveCursorSectionKind("product-jolio", "/products/jolio")).toBe("product-jolio");
    expect(resolveCursorSectionKind("product-jolio-noel", "/products/jolio-noel")).toBe(
      "product-jolio-noel",
    );
    expect(resolveCursorSectionKind("home", "/zh/products/jolio-noel")).toBe("product-jolio-noel");
    expect(resolveCursorSectionKind("products-gallery", "/products")).toBe("products");
    expect(resolveCursorSectionKind("weekly", "/weekly/001")).toBe("weekly");
    expect(resolveCursorSectionKind("essays", "/zh/essays/quiet-ai")).toBe("essays");
    expect(resolveCursorSectionKind("home-hero", "/")).toBe("home");

    expect(resolveSectionLabel(tEn, "product-ruum", "/")).toBe("Viewing Ruum");
    expect(resolveSectionLabel(tZh, "product-ruum", "/")).toBe("正在浏览 Ruum");
    expect(resolveSectionLabel(tEn, "product-tuulik", "/")).toBe("Viewing Tuulik");
    expect(resolveSectionLabel(tEn, "product-lernstoff", "/")).toBe("Viewing Lernstoff");
    expect(resolveSectionLabel(tEn, "product-jolio", "/")).toBe("Viewing Jolio");
    expect(resolveSectionLabel(tEn, "product-jolio-noel", "/")).toBe("Viewing Jolio Noel");
    expect(resolveSectionLabel(tZh, "product-jolio-noel", "/")).toBe("正在浏览 Jolio Noel");
    expect(resolveSectionLabel(tEn, "products-gallery", "/products")).toBe("Exploring Products");
    expect(resolveSectionLabel(tEn, "weekly", "/weekly")).toBe("Reading Weekly");
    expect(resolveSectionLabel(tEn, "weekly", "/weekly/001")).toBe("Reading Weekly #01");
    expect(resolveSectionLabel(tEn, "weekly-012", "/")).toBe("Reading Weekly #12");
    expect(extractWeeklyIssue("weekly", "/zh/weekly/007")).toBe("07");
    expect(extractWeeklyIssue("weekly", "/weekly")).toBeNull();
    expect(resolveSectionLabel(tEn, "essays", "/essays/notes")).toBe("Browsing Essays");
    expect(resolveSectionLabel(tEn, "home-hero", "/")).toBe("Exploring Home");
    expect(resolveSectionLabel(tZh, "weekly", "/zh/weekly")).toBe("阅读好物周刊");
    expect(resolveSectionLabel(tZh, "weekly", "/zh/weekly/001")).toBe("阅读好物周刊 #01");
    expect(resolveSectionLabel(tZh, "essays", "/zh/essays/notes")).toBe("浏览思考随笔");
    expect(resolveSectionLabel(tZh, "home", "/zh")).toBe("探索首页");

    for (let s = 0; s < CURSOR_STYLE_COUNT; s += 1) {
      expect(getStyleLabel(tEn, s)).not.toContain("cursors.styles.");
      expect(getStyleLabel(tZh, s)).not.toContain("cursors.styles.");
    }
    for (let c = 0; c < CURSOR_COLOR_COUNT; c += 1) {
      expect(getColorLabel(tEn, c)).not.toContain("cursors.colors.");
      expect(getColorLabel(tZh, c)).not.toContain("cursors.colors.");
    }
  });

  it("renders 8 distinct crisp vector cursor glyphs", () => {
    const svgs = new Set<string>();
    for (let s = 0; s < CURSOR_STYLE_COUNT; s += 1) {
      const html = renderToStaticMarkup(
        createElement(CursorGlyph, { styleIndex: s, color: "#58F2B6" }),
      );
      expect(html).toContain("<svg");
      expect(html).toContain("#58F2B6");
      svgs.add(html);
    }
    expect(svgs.size).toBe(8);
  });

  it("renders collapsed CursorPanel by default with mobile-compact trigger, online count, and a11y attributes", () => {
    const tEn = createIslandTranslator(pickNamespaceMessages("en", "cursors"));
    const html = renderToStaticMarkup(
      createElement(CursorPanel, {
        t: tEn,
        theme: "dark",
        status: "connected",
        self: {
          sid: "self1",
          style: 2,
          color: 1,
          name: "Mac · Quiet Owl #12",
          auth: false,
          route: "/",
          section: "home",
          x: 0.5,
          y: 0.5,
        },
        pref: { style: 2, color: 1 },
        authUser: null,
        onlineCount: 3,
        currentRoute: "/",
        currentSection: "home-hero",
        hiddenByUser: false,
        reducedMotion: false,
        onUpdatePref: () => {},
        onToggleHidden: () => {},
      }),
    );

    expect(html).toContain('data-cursor-panel="true"');
    expect(html).toContain('data-panel-open="false"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("aria-controls=");
    expect(html).toContain('aria-label="Customize virtual cursor"');
    expect(html).toContain("3 exploring");
    expect(html).toContain("h-10 w-10 md:h-auto md:w-auto");
    expect(html).not.toContain('data-cursor-name-input="true"');

    // Expanded dark panel asserts 8 styles, 10 swatches, maxLength=20 input, role=switch, WCAG AA classes
    const expandedDarkHtml = renderToStaticMarkup(
      createElement(CursorPanel, {
        t: tEn,
        theme: "dark",
        status: "connected",
        self: {
          sid: "self1",
          style: 2,
          color: 1,
          name: "Mac · Quiet Owl #12",
          auth: false,
          route: "/weekly/001",
          section: "weekly",
          x: 0.5,
          y: 0.5,
        },
        pref: { style: 2, color: 1 },
        authUser: null,
        onlineCount: 3,
        currentRoute: "/weekly/001",
        currentSection: "weekly",
        hiddenByUser: false,
        reducedMotion: false,
        defaultOpen: true,
        onUpdatePref: () => {},
        onToggleHidden: () => {},
      }),
    );
    expect(expandedDarkHtml).toContain('data-panel-open="true"');
    expect(expandedDarkHtml).toContain('aria-expanded="true"');
    expect(expandedDarkHtml).toContain("aria-controls=");
    expect(expandedDarkHtml).toContain("Reading Weekly #01");
    expect(expandedDarkHtml).toContain('data-cursor-style-option="7"');
    expect(expandedDarkHtml).toContain('data-cursor-color-option="9"');
    expect(expandedDarkHtml).toContain('data-cursor-name-input="true"');
    expect(expandedDarkHtml).toContain('maxLength="20"');
    expect(expandedDarkHtml).toContain('role="switch"');
    expect(expandedDarkHtml).toContain('aria-checked="false"');
    expect(expandedDarkHtml).toContain("border-white/25");
    expect(expandedDarkHtml).not.toContain("opacity-55");
    expect(expandedDarkHtml).not.toContain("dark:border-white/20");

    // Light theme + hiddenByUser + zh translation renders high-contrast light surface
    const tZh = createIslandTranslator(pickNamespaceMessages("zh", "cursors"));
    const zhLightHtml = renderToStaticMarkup(
      createElement(CursorPanel, {
        t: tZh,
        theme: "light",
        status: "connected",
        self: {
          sid: "self1",
          style: 4,
          color: 0,
          name: "JsonLee",
          auth: true,
          route: "/zh/products/ruum",
          section: "product-ruum",
          x: 0.5,
          y: 0.5,
        },
        pref: { style: 4, color: 0, name: "JsonLee" },
        authUser: { userId: "u1", displayName: "JsonLee" },
        onlineCount: 5,
        currentRoute: "/zh/products/ruum",
        currentSection: "product-ruum",
        hiddenByUser: true,
        reducedMotion: true,
        defaultOpen: true,
        onUpdatePref: () => {},
        onToggleHidden: () => {},
      }),
    );
    expect(zhLightHtml).toContain('data-theme="light"');
    expect(zhLightHtml).toContain("5 人正在探索");
    expect(zhLightHtml).toContain("#047857");
    expect(zhLightHtml).toContain('aria-checked="true"');
    expect(zhLightHtml).toContain("border-black/20");
    expect(zhLightHtml).not.toContain("opacity-55");
  });

  it("verifies Escape cancellation guard and WCAG AA peer pill contract in panel/layer sources", () => {
    const panelSrc = readFileSync(resolve(root, "src/components/cursors/CursorPanel.tsx"), "utf8");
    const layerSrc = readFileSync(resolve(root, "src/components/cursors/CursorLayer.tsx"), "utf8");
    expect(panelSrc).toContain("skipBlurFlushRef.current = true");
    expect(panelSrc).toContain("setDraftName(activeName)");
    expect(panelSrc).not.toContain("opacity-55");
    expect(panelSrc).not.toContain("dark:border-white/20");
    expect(layerSrc).not.toContain("opacity-55");
  });
});

describe("PresenceWsClient preferences, hidden toggle, hover section, and Phase 3 auth hook", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("jsonlee.blog.presence.wsClient")];
  });

  it("persists pref and hidden flags to localStorage safely and restores pref on hello", () => {
    const storage = createMemoryStorage({
      [CURSORS_PREF_STORAGE_KEY]: JSON.stringify({
        style: 4,
        color: 6,
        name: "  <script>alert(1)</script>Json\u200B  ",
      }),
      [CURSORS_HIDDEN_STORAGE_KEY]: "1",
    });
    const env = setupMockBrowserEnv({
      storage,
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    });

    expect(readStoredPref()).toEqual({ style: 4, color: 6, name: "Json" });
    expect(readHiddenPreference()).toBe(true);

    const client = new PresenceWsClient();
    client.start();
    expect(client.getSnapshot().hidden).toBe(true);
    expect(client.getSnapshot().pref).toEqual({ style: 4, color: 6, name: "Json" });

    const ws = env.createdSockets[0];
    ws.readyState = env.MockBrowserWebSocket.OPEN;
    ws.emit("open");

    const helloFrame = JSON.parse(ws.sent[0]) as {
      t: string;
      pref?: { style?: number; color?: number; name?: string };
    };
    expect(helloFrame.t).toBe("hello");
    expect(helloFrame.pref).toEqual({ style: 4, color: 6, name: "Json" });

    // Update pref persists to localStorage and transmits pref frame
    ws.sent = [];
    client.updatePref({ style: 7, color: 2, name: "<b>NewName</b>" });
    expect(JSON.parse(storage.getItem(CURSORS_PREF_STORAGE_KEY)!)).toEqual({
      style: 7,
      color: 2,
      name: "NewName",
    });
    expect(JSON.parse(ws.sent[0])).toEqual({
      t: "pref",
      style: 7,
      color: 2,
      name: "NewName",
    });

    // Toggle hidden persists "1" / removes key
    client.setHidden(false);
    expect(storage.getItem(CURSORS_HIDDEN_STORAGE_KEY)).toBeNull();
    expect(client.getSnapshot().hidden).toBe(false);

    writeHiddenPreference(true);
    expect(storage.getItem(CURSORS_HIDDEN_STORAGE_KEY)).toBe("1");

    // Corrupted JSON degrades safely
    storage.setItem(CURSORS_PREF_STORAGE_KEY, "{broken");
    expect(readStoredPref()).toEqual({});
    writeStoredPref({});
    expect(storage.getItem(CURSORS_PREF_STORAGE_KEY)).toBeNull();
  });

  it("syncs cross-tab storage events (pref & hidden) to live socket and handles localStorage.clear() (key === null)", () => {
    const storage = createMemoryStorage();
    const env = setupMockBrowserEnv({
      storage,
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    });

    const client = new PresenceWsClient();
    client.start();
    const ws = env.createdSockets[0];
    ws.readyState = env.MockBrowserWebSocket.OPEN;
    ws.emit("open");
    ws.emit("message", {
      data: JSON.stringify({
        t: "welcome",
        self: {
          sid: "s1",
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
    ws.sent = [];

    // Another tab writes blog:cursors:pref
    storage.setItem(
      CURSORS_PREF_STORAGE_KEY,
      JSON.stringify({ style: 3, color: 5, name: "CrossTabUser" }),
    );
    for (const cb of env.winListeners.get("storage") ?? []) {
      cb({ key: CURSORS_PREF_STORAGE_KEY } as unknown as Event);
    }

    expect(client.getSnapshot().pref).toEqual({ style: 3, color: 5, name: "CrossTabUser" });
    expect(client.getSnapshot().self?.style).toBe(3);
    expect(client.getSnapshot().self?.color).toBe(5);
    expect(client.getSnapshot().self?.name).toBe("CrossTabUser");
    expect(JSON.parse(ws.sent[0])).toEqual({
      t: "pref",
      style: 3,
      color: 5,
      name: "CrossTabUser",
    });

    // Another tab sets blog:cursors:hidden = "1"
    storage.setItem(CURSORS_HIDDEN_STORAGE_KEY, "1");
    for (const cb of env.winListeners.get("storage") ?? []) {
      cb({ key: CURSORS_HIDDEN_STORAGE_KEY } as unknown as Event);
    }
    expect(client.getSnapshot().hidden).toBe(true);

    // Another tab invokes localStorage.clear() (event.key === null)
    storage.clear();
    for (const cb of env.winListeners.get("storage") ?? []) {
      cb({ key: null } as unknown as Event);
    }
    expect(client.getSnapshot().hidden).toBe(false);
    expect(client.getSnapshot().pref).toEqual({});
  });

  it("keeps snapshot.peers referentially stable across section-only changes", () => {
    vi.useFakeTimers();
    const env = setupMockBrowserEnv({
      pathname: "/",
      sectionAttr: "home-hero",
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    });
    const client = new PresenceWsClient();
    client.start();
    const ws = env.createdSockets[0];
    ws.readyState = env.MockBrowserWebSocket.OPEN;
    ws.emit("open");
    ws.emit("message", {
      data: JSON.stringify({
        t: "welcome",
        self: {
          sid: "s1",
          style: 0,
          color: 0,
          name: "Mac · Quiet Owl #10",
          auth: false,
          route: "/",
          section: "home",
          x: 0.5,
          y: 0.5,
        },
        peers: [
          {
            sid: "p1",
            style: 1,
            color: 2,
            name: "Peer 1",
            auth: false,
            route: "/",
            section: "home",
            x: 0.2,
            y: 0.2,
          },
        ],
        onlineCount: 2,
      }),
    });

    const peersBefore = client.getSnapshot().peers;
    client.setHidden(true);
    expect(client.getSnapshot().peers).toBe(peersBefore);
  });

  it("updates section awareness from hovered [data-cursor-section] with 250ms debounce", () => {
    vi.useFakeTimers();
    const env = setupMockBrowserEnv({
      pathname: "/",
      sectionAttr: "home-hero",
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    });

    const client = new PresenceWsClient();
    client.start();
    const ws = env.createdSockets[0];
    ws.readyState = env.MockBrowserWebSocket.OPEN;
    ws.emit("open");
    ws.sent = [];

    const ruumTarget = {
      closest: (selector: string) =>
        selector === "[data-cursor-section]"
          ? { dataset: { cursorSection: "product-ruum" } }
          : null,
    };

    for (const cb of env.winListeners.get("pointermove") ?? []) {
      cb({ clientX: 300, clientY: 200, target: ruumTarget } as unknown as Event);
    }

    expect(client.getSnapshot().currentSection).toBe("product-ruum");
    // Before 250ms debounce, no route frame sent yet (only move frame)
    expect(ws.sent.some((raw) => JSON.parse(raw).t === "route")).toBe(false);

    vi.advanceTimersByTime(260);
    const routeFrame = ws.sent.map((raw) => JSON.parse(raw)).find((f) => f.t === "route");
    expect(routeFrame).toEqual({
      t: "route",
      route: "/",
      section: "product-ruum",
    });
  });

  it("silently ignores 404 / network errors from /api/auth/me and syncs OAuth displayName when present", async () => {
    const ok404 = await probeOptionalAuthUser(
      vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch,
    );
    expect(ok404).toBeNull();

    const networkErr = await probeOptionalAuthUser(
      vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch,
    );
    expect(networkErr).toBeNull();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        authenticated: true,
        user: { userId: "usr-01", displayName: "<script>x</script>JsonLee" },
      }),
    });

    const env = setupMockBrowserEnv({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const client = new PresenceWsClient();
    client.start();
    expect(fetchMock).toHaveBeenCalledWith(AUTH_ME_ENDPOINT, expect.any(Object));

    const ws = env.createdSockets[0];
    ws.readyState = env.MockBrowserWebSocket.OPEN;
    ws.emit("open");
    ws.emit("message", {
      data: JSON.stringify({
        t: "welcome",
        self: {
          sid: "s1",
          style: 0,
          color: 0,
          name: "Mac · Quiet Owl #11",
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

    await new Promise((resolveTick) => setTimeout(resolveTick, 0));

    expect(client.getSnapshot().authUser).toEqual({
      userId: "usr-01",
      displayName: "JsonLee",
    });
    expect(client.getSnapshot().self?.name).toBe("JsonLee");
    expect(client.getSnapshot().self?.auth).toBe(true);
    expect(
      ws.sent.some((raw) => raw.includes('"t":"pref"') && raw.includes('"name":"JsonLee"')),
    ).toBe(true);
  });
});

describe("CursorLayer SSR, light mode, hidden suppression, and BaseLayout cross-locale wiring", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("jsonlee.blog.presence.wsClient")];
  });

  it("resolves document lang for astro:page-load cross-locale hot-switching and suppresses hidden peers", () => {
    expect(
      resolveLocaleFromDocument({ documentElement: { lang: "zh-CN" } } as Document, "en"),
    ).toBe("zh");
    expect(resolveLocaleFromDocument({ documentElement: { lang: "en" } } as Document, "zh")).toBe(
      "en",
    );

    const storage = createMemoryStorage({ [CURSORS_HIDDEN_STORAGE_KEY]: "1" });
    const env = setupMockBrowserEnv({
      storage,
      lang: "zh-CN",
      theme: "light",
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 404 }),
    });

    const client = getPresenceClient();
    client.start();
    const ws = env.createdSockets[0];
    ws.readyState = env.MockBrowserWebSocket.OPEN;
    ws.emit("open");
    ws.emit("message", {
      data: JSON.stringify({
        t: "welcome",
        self: {
          sid: "self",
          style: 0,
          color: 0,
          name: "Mac · Quiet Owl #10",
          auth: false,
          route: "/zh",
          section: "home",
          x: 0.5,
          y: 0.5,
        },
        peers: [
          {
            sid: "peer-1",
            style: 1,
            color: 2,
            name: "Win · Prism Fox #44",
            auth: false,
            route: "/zh/products/ruum",
            section: "product-ruum",
            x: 0.3,
            y: 0.4,
          },
        ],
        onlineCount: 2,
      }),
    });

    const messagesByLocale = {
      en: pickNamespaceMessages("en", "cursors"),
      zh: pickNamespaceMessages("zh", "cursors"),
    };

    // Client snapshot holds hidden=true and peer-1; SSR getServerSnapshot stays safe & empty
    expect(client.getSnapshot().hidden).toBe(true);
    expect(client.getSnapshot().peers).toHaveLength(1);

    const ssrHtml = renderToStaticMarkup(
      createElement(CursorLayer, { messagesByLocale, initialLocale: "en" }),
    );
    expect(ssrHtml).toContain('data-cursor-locale="zh"');
    expect(ssrHtml).not.toContain('data-cursor-peer="peer-1"');
    expect(ssrHtml).toContain("离线独览");

    // Verify client peer selection cap (desktop 8, mobile 4, same-route prioritized)
    const manyPeers = Array.from({ length: 10 }, (_, idx) => ({
      sid: `p-${idx}`,
      style: idx % 8,
      color: idx % 10,
      name: `Peer ${idx}`,
      auth: false,
      route: idx === 9 ? "/zh/products/ruum" : "/other",
      section: "home",
      x: 0.5,
      y: 0.5,
      lastUpdatedAt: idx * 100,
    }));
    const desktopVisible = selectVisiblePeers(manyPeers, "/zh/products/ruum", false);
    const mobileVisible = selectVisiblePeers(manyPeers, "/zh/products/ruum", true);
    expect(desktopVisible).toHaveLength(8);
    expect(mobileVisible).toHaveLength(4);
    expect(desktopVisible[0].sid).toBe("p-9");
    expect(mobileVisible[0].sid).toBe("p-9");

    client.setHidden(false);
    expect(client.getSnapshot().hidden).toBe(false);
  });

  it("wires bilingual messagesByLocale and initialLocale in BaseLayout without touching <head> SEO tags", () => {
    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");
    expect(baseLayout).toContain('pickNamespaceMessages("en", "cursors")');
    expect(baseLayout).toContain('pickNamespaceMessages("zh", "cursors")');
    expect(baseLayout).toContain('transition:persist="cursor-layer"');
    expect(baseLayout).toContain("messagesByLocale={cursorMessagesByLocale}");
    expect(baseLayout).toContain("initialLocale={locale}");
    // Ensure <head> canonical/hreflang/og/twitter tags remain intact
    expect(baseLayout).toContain('<link rel="canonical" href={canonicalUrl} />');
    expect(baseLayout).toContain('<meta name="twitter:card" content="summary" />');
  });

  it("uses Mac OS 8/9 Platinum tool palette surfaces, light-default SSR theme, external trigger exemption, and blog:cursors:toggle-panel toggle lifecycle", () => {
    const panelSrc = readFileSync(resolve(root, "src/components/cursors/CursorPanel.tsx"), "utf8");
    const layerSrc = readFileSync(resolve(root, "src/components/cursors/CursorLayer.tsx"), "utf8");

    expect(CURSOR_PANEL_TOGGLE_EVENT).toBe("blog:cursors:toggle-panel");
    expect(panelSrc).toContain("os-panel");
    expect(panelSrc).toContain("os-pill");
    expect(panelSrc).toContain("mac-window");
    expect(panelSrc).toContain("mac-window-titlebar");
    expect(panelSrc).toContain("mac-window-titlebar-stripes");
    expect(panelSrc).toContain("mac-inset");
    expect(panelSrc).toContain("mac-btn");
    expect(panelSrc).toContain("mac-control-strip");
    expect(panelSrc).toContain("[data-cursor-panel-external-trigger]");
    expect(panelSrc).not.toMatch(/\bmirror-(surface|elevated|nav|pill|highlight)\b/);
    expect(panelSrc).not.toContain("backdrop-filter");

    expect(layerSrc).toContain("os-pill");
    expect(layerSrc).toContain('useState<"dark" | "light">("light")');
    expect(layerSrc).not.toMatch(/\bmirror-(surface|elevated|nav|pill|highlight)\b/);
    expect(layerSrc).not.toContain("backdrop-filter");
    expect(layerSrc).not.toContain("#484b54");
    expect(layerSrc).not.toContain("#a6a8b1");

    // Mount CursorPanel dynamically to verify external trigger pointerdown exemption + window toggle event
    class MiniNode {
      nodeType: number;
      parentNode: MiniNode | null = null;
      childNodes: MiniNode[] = [];
      ownerDocument: MiniDocument;
      constructor(nodeType: number, ownerDocument: MiniDocument) {
        this.nodeType = nodeType;
        this.ownerDocument = ownerDocument;
      }
      get parentElement(): MiniElement | null {
        return this.parentNode instanceof MiniElement ? this.parentNode : null;
      }
      appendChild(child: MiniNode): MiniNode {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
      }
      insertBefore(child: MiniNode, ref: MiniNode | null): MiniNode {
        if (!ref) return this.appendChild(child);
        if (child.parentNode) child.parentNode.removeChild(child);
        const idx = this.childNodes.indexOf(ref);
        child.parentNode = this;
        if (idx === -1) this.childNodes.push(child);
        else this.childNodes.splice(idx, 0, child);
        return child;
      }
      removeChild(child: MiniNode): MiniNode {
        const idx = this.childNodes.indexOf(child);
        if (idx !== -1) this.childNodes.splice(idx, 1);
        child.parentNode = null;
        return child;
      }
      contains(target: MiniNode | null): boolean {
        let cur: MiniNode | null = target;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentNode;
        }
        return false;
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
      constructor(
        tagName: string,
        ownerDocument: MiniDocument,
        ns = "http://www.w3.org/1999/xhtml",
      ) {
        super(1, ownerDocument);
        this.tagName = tagName.toUpperCase();
        this.namespaceURI = ns;
      }
      get localName(): string {
        return this.tagName.toLowerCase();
      }
      get nodeName(): string {
        return this.tagName;
      }
      setAttribute(name: string, value: string): void {
        this.attributes.set(name, String(value));
        if (name === "class") this.className = String(value);
      }
      getAttribute(name: string): string | null {
        return this.attributes.get(name) ?? null;
      }
      removeAttribute(name: string): void {
        this.attributes.delete(name);
      }
      closest(selector: string): MiniElement | null {
        const attrMatch = selector.match(/^\[([a-z0-9-]+)\]$/i);
        if (!attrMatch) return null;
        const attrName = attrMatch[1];
        if (this.attributes.has(attrName)) {
          return this;
        }
        let cur: MiniNode | null = this.parentNode;
        while (cur) {
          if (cur instanceof MiniElement && cur.attributes.has(attrName)) {
            return cur;
          }
          cur = cur.parentNode;
        }
        return null;
      }
      addEventListener(): void {}
      removeEventListener(): void {}
      focus(): void {}
      findFirst(predicate: (el: MiniElement) => boolean): MiniElement | null {
        if (predicate(this)) return this;
        for (const child of this.childNodes) {
          if (child instanceof MiniElement) {
            const match = child.findFirst(predicate);
            if (match) return match;
          }
        }
        return null;
      }
    }

    const docListeners = new Map<string, Set<(event: unknown) => void>>();
    const winListeners = new Map<string, Set<(event: unknown) => void>>();

    class MiniDocument {
      nodeType = 9;
      documentElement: MiniElement;
      body: MiniElement;
      activeElement: MiniElement | null = null;
      defaultView: unknown = null;
      constructor() {
        this.documentElement = new MiniElement("html", this);
        this.documentElement.dataset.theme = "light";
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
      addEventListener(type: string, cb: (event: unknown) => void): void {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)!.add(cb);
      }
      removeEventListener(type: string, cb: (event: unknown) => void): void {
        docListeners.get(type)?.delete(cb);
      }
    }

    const doc = new MiniDocument();
    const container = doc.createElement("div");
    const win = {
      document: doc,
      HTMLIFrameElement: class HTMLIFrameElement {},
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: (type: string, cb: (event: unknown) => void) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type)!.add(cb);
      },
      removeEventListener: (type: string, cb: (event: unknown) => void) => {
        winListeners.get(type)?.delete(cb);
      },
    };
    doc.defaultView = win;

    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("Node", MiniNode);
    vi.stubGlobal("Element", MiniElement);
    vi.stubGlobal("HTMLElement", MiniElement);

    const tEn = createIslandTranslator(pickNamespaceMessages("en", "cursors"));
    const reactRoot = createRoot(container as unknown as Element);

    act(() => {
      reactRoot.render(
        createElement(CursorPanel, {
          t: tEn,
          theme: "light",
          status: "connected",
          self: null,
          pref: {},
          authUser: null,
          onlineCount: 2,
          currentRoute: "/",
          currentSection: "home",
          hiddenByUser: false,
          reducedMotion: false,
          onUpdatePref: () => {},
          onToggleHidden: () => {},
        }),
      );
    });

    const getPanelOpen = () =>
      container
        .findFirst((el) => el.getAttribute("data-cursor-panel") === "true")
        ?.getAttribute("data-panel-open");

    expect(getPanelOpen()).toBe("false");
    expect(winListeners.get(CURSOR_PANEL_TOGGLE_EVENT)?.size).toBe(1);

    // 1. External event opens panel
    act(() => {
      for (const cb of winListeners.get(CURSOR_PANEL_TOGGLE_EVENT) ?? []) cb({});
    });
    expect(getPanelOpen()).toBe("true");

    // 2. Pointerdown on a child inside [data-cursor-panel-external-trigger] MUST NOT close the panel
    const externalTriggerBtn = doc.createElement("button");
    externalTriggerBtn.setAttribute("data-cursor-panel-external-trigger", "true");
    const externalTriggerChild = doc.createElement("span");
    externalTriggerBtn.appendChild(externalTriggerChild);

    act(() => {
      for (const cb of docListeners.get("pointerdown") ?? []) {
        cb({ target: externalTriggerChild });
      }
    });
    expect(getPanelOpen()).toBe("true");

    // 3. Subsequent click dispatches toggle event -> closes panel cleanly (no close-then-reopen race)
    act(() => {
      for (const cb of winListeners.get(CURSOR_PANEL_TOGGLE_EVENT) ?? []) cb({});
    });
    expect(getPanelOpen()).toBe("false");

    // 4. Re-open via external event, then click truly outside element -> closes panel
    act(() => {
      for (const cb of winListeners.get(CURSOR_PANEL_TOGGLE_EVENT) ?? []) cb({});
    });
    expect(getPanelOpen()).toBe("true");

    const unrelatedOutside = doc.createElement("div");
    act(() => {
      for (const cb of docListeners.get("pointerdown") ?? []) {
        cb({ target: unrelatedOutside });
      }
    });
    expect(getPanelOpen()).toBe("false");

    // 5. Unmount removes window toggle listener
    act(() => {
      reactRoot.unmount();
    });
    expect(winListeners.get(CURSOR_PANEL_TOGGLE_EVENT)?.size ?? 0).toBe(0);
  });
});
