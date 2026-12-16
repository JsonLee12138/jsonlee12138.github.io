import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MacDesktopWorkspace } from "../src/components/desktop/MacDesktopWorkspace";
import type { DesktopCatalogData } from "../src/components/desktop/MacFinderViews";
import { MacWindowFrame } from "../src/components/desktop/MacWindowFrame";
import { MacMenuBarInteractive } from "../src/components/os/MacMenuBarInteractive";
import {
  CURSOR_PANEL_TOGGLE_EVENT,
  INITIAL_OS_CLOCK,
  OsStatusCluster,
  formatOsClock,
} from "../src/components/os/OsStatusCluster";
import { pickNamespaceMessages } from "../src/i18n";
import {
  DESKTOP_COMMAND_EVENT,
  DESKTOP_STATE_EVENT,
  dispatchDesktopCommand,
  type DesktopCommandDetail,
} from "../src/lib/desktop-events";
import { createInitialDesktopState } from "../src/lib/desktop-wm";
import enCommon from "../src/locales/en/common.json";
import enHome from "../src/locales/en/home.json";
import zhCommon from "../src/locales/zh/common.json";
import zhHome from "../src/locales/zh/home.json";

const root = resolve(import.meta.dirname, "..");

const S3_TOUCHED_SOURCES = [
  "src/layouts/BaseLayout.astro",
  "src/components/os/OsMenuBar.astro",
  "src/components/os/OsStatusCluster.tsx",
  "src/components/os/MacMenuBarInteractive.tsx",
  "src/components/HomeLanding.astro",
  "src/pages/index.astro",
  "src/pages/zh/index.astro",
  "src/components/desktop/MacDesktopWorkspace.tsx",
  "src/components/desktop/MacWindowFrame.tsx",
  "src/components/desktop/MacDesktopIcons.tsx",
  "src/components/desktop/MacControlStrip.tsx",
  "src/components/desktop/MacFinderViews.tsx",
] as const;

const SAMPLE_CATALOG: DesktopCatalogData = {
  locale: "en",
  products: [
    {
      slug: "ruum",
      name: "Ruum",
      tagline: "Fast local-first disk space analyzer for macOS.",
      category: "macOS Utility",
      statusLabel: "Released",
      statusTone: "active",
      platforms: ["macOS"],
      href: "/products/ruum",
    },
    {
      slug: "tuulik",
      name: "Tuulik",
      tagline: "Calm Everyday AI desktop companion.",
      category: "AI Companion",
      statusLabel: "Beta",
      statusTone: "muted",
      platforms: ["macOS", "Web"],
      href: "/products/tuulik",
    },
  ],
  weekly: [
    {
      slug: "001-everyday-ai-tools",
      issueLabel: "#01",
      title: "Everyday AI Tools Worth Keeping",
      description: "Practical local-first tools that stay out of your way.",
      publishedAt: "2026-04-01",
      picksLabel: "4 picks",
      href: "/weekly/001-everyday-ai-tools",
    },
  ],
  essays: [
    {
      slug: "quiet-everyday-ai",
      title: "Quiet Everyday AI",
      description: "Why software should feel calm, tactile, and local-first.",
      publishedAt: "2026-03-20",
      seriesLabel: "Design Notes",
      readingTimeLabel: "5 min read",
      href: "/essays/quiet-everyday-ai",
    },
  ],
  paths: {
    products: "/products",
    weekly: "/weekly",
    essays: "/essays",
    rss: "/rss.xml",
  },
};

interface MiniEvent {
  type: string;
  target: unknown;
  currentTarget: unknown;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  button?: number;
  pointerId?: number;
  clientX?: number;
  clientY?: number;
  key?: string;
  detail?: unknown;
  propagationStopped: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

function createDesktopMiniDom(options?: { isMobile?: boolean; initialTheme?: "light" | "dark" }) {
  const docListenerCounts = new Map<string, number>();
  const winListenerCounts = new Map<string, number>();
  const docListeners = new Map<string, Set<(event: MiniEvent) => void>>();
  const winListeners = new Map<string, Set<(event: MiniEvent) => void>>();
  const storageMap = new Map<string, string>();
  const clipboardWrite = vi.fn().mockResolvedValue(undefined);
  const capturedPointers = new Map<unknown, Set<number>>();
  const captureLog: Array<{ action: "set" | "release"; pointerId: number }> = [];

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

    get firstChild(): MiniNode | null {
      return this.childNodes[0] ?? null;
    }

    get lastChild(): MiniNode | null {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }

    get nextSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }

    get previousSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
    }

    appendChild<T extends MiniNode>(child: T): T {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }

    insertBefore<T extends MiniNode>(child: T, ref: MiniNode | null): T {
      if (!ref) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }

    removeChild<T extends MiniNode>(child: T): T {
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

  class MiniStyle {
    [key: string]: unknown;
    setProperty(name: string, value: string): void {
      this[name] = value;
    }
    removeProperty(name: string): void {
      delete this[name];
    }
  }

  class MiniElement extends MiniNode {
    tagName: string;
    namespaceURI: string;
    attributes = new Map<string, string>();
    style = new MiniStyle();
    dataset: Record<string, string> = {};
    className = "";
    id = "";
    value = "";
    href = "";
    disabled = false;
    private readonly listeners = new Map<string, Set<(event: MiniEvent) => void>>();

    constructor(tagName: string, ownerDocument: MiniDocument, ns = "http://www.w3.org/1999/xhtml") {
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

    get textContent(): string {
      let out = "";
      for (const child of this.childNodes) {
        if (child instanceof MiniText) {
          out += child.nodeValue;
        } else if (child instanceof MiniElement) {
          out += child.textContent;
        }
      }
      return out;
    }

    set textContent(next: string) {
      this.childNodes = [];
      if (next) {
        this.appendChild(new MiniText(next, this.ownerDocument));
      }
    }

    setAttribute(name: string, value: string): void {
      const str = String(value);
      this.attributes.set(name, str);
      if (name === "class") this.className = str;
      if (name === "id") this.id = str;
      if (name === "href") this.href = str;
      if (name === "disabled") this.disabled = true;
      if (name.startsWith("data-")) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }

    setAttributeNS(_ns: string | null, name: string, value: string): void {
      this.setAttribute(name, value);
    }

    getAttribute(name: string): string | null {
      if (name === "class" && this.className) return this.className;
      if (name === "id" && this.id) return this.id;
      return this.attributes.get(name) ?? null;
    }

    hasAttribute(name: string): boolean {
      return this.attributes.has(name);
    }

    removeAttribute(name: string): void {
      this.attributes.delete(name);
      if (name === "class") this.className = "";
      if (name === "id") this.id = "";
      if (name === "disabled") this.disabled = false;
    }

    closest(selector: string): MiniElement | null {
      const targetTag = selector.trim().toUpperCase();
      if (this.tagName === targetTag) {
        return this;
      }
      let cur: MiniNode | null = this.parentNode;
      while (cur) {
        if (cur instanceof MiniElement && cur.tagName === targetTag) {
          return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    }

    addEventListener(type: string, cb: (event: MiniEvent) => void): void {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(cb);
    }

    removeEventListener(type: string, cb: (event: MiniEvent) => void): void {
      this.listeners.get(type)?.delete(cb);
    }

    setPointerCapture(pointerId: number): void {
      if (!capturedPointers.has(this)) capturedPointers.set(this, new Set());
      capturedPointers.get(this)!.add(pointerId);
      captureLog.push({ action: "set", pointerId });
    }

    releasePointerCapture(pointerId: number): void {
      capturedPointers.get(this)?.delete(pointerId);
      captureLog.push({ action: "release", pointerId });
    }

    hasPointerCapture(pointerId: number): boolean {
      return Boolean(capturedPointers.get(this)?.has(pointerId));
    }

    dispatchEvent(event: MiniEvent): boolean {
      const chain: Array<MiniElement | MiniDocument | typeof win> = [this];
      let cur: MiniNode | null = this.parentNode;
      while (cur) {
        if (cur instanceof MiniElement) {
          chain.push(cur);
        }
        cur = cur.parentNode;
      }
      chain.push(this.ownerDocument);
      chain.push(win);

      for (const node of chain) {
        if (event.propagationStopped) break;
        event.currentTarget = node;
        if (node instanceof MiniElement) {
          for (const cb of Array.from(node.listeners.get(event.type) ?? [])) {
            cb(event);
          }
        } else if (node === this.ownerDocument) {
          for (const cb of Array.from(docListeners.get(event.type) ?? [])) {
            cb(event);
          }
        } else {
          for (const cb of Array.from(winListeners.get(event.type) ?? [])) {
            cb(event);
          }
        }
        if (!event.bubbles) break;
      }
      return !event.defaultPrevented;
    }

    click(): void {
      const event = makeEvent("click", this, { button: 0 });
      this.dispatchEvent(event);
    }

    focus(): void {
      this.ownerDocument.activeElement = this;
    }

    select(): void {}

    getBoundingClientRect() {
      return {
        left: 0,
        top: 30,
        width: options?.isMobile ? 390 : 1280,
        height: options?.isMobile ? 804 : 760,
        right: options?.isMobile ? 390 : 1280,
        bottom: options?.isMobile ? 834 : 790,
      };
    }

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

    findAll(predicate: (el: MiniElement) => boolean, acc: MiniElement[] = []): MiniElement[] {
      if (predicate(this)) acc.push(this);
      for (const child of this.childNodes) {
        if (child instanceof MiniElement) {
          child.findAll(predicate, acc);
        }
      }
      return acc;
    }
  }

  function makeEvent(type: string, target: unknown, extra: Partial<MiniEvent> = {}): MiniEvent {
    return {
      type,
      target,
      currentTarget: target,
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      propagationStopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.propagationStopped = true;
      },
      ...extra,
    };
  }

  class MiniDocument {
    nodeType = 9;
    documentElement: MiniElement;
    body: MiniElement;
    head: MiniElement;
    activeElement: MiniElement | null = null;
    defaultView: unknown = null;

    constructor() {
      this.documentElement = new MiniElement("html", this);
      this.documentElement.dataset.theme = options?.initialTheme ?? "light";
      this.documentElement.dataset.desktopPattern = "periwinkle";
      this.body = new MiniElement("body", this);
      this.head = new MiniElement("head", this);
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

    addEventListener(type: string, cb: (event: MiniEvent) => void): void {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      const before = docListeners.get(type)!.size;
      docListeners.get(type)!.add(cb);
      if (docListeners.get(type)!.size > before) {
        docListenerCounts.set(type, (docListenerCounts.get(type) ?? 0) + 1);
      }
    }

    removeEventListener(type: string, cb: (event: MiniEvent) => void): void {
      const removed = docListeners.get(type)?.delete(cb);
      if (removed) {
        docListenerCounts.set(type, Math.max(0, (docListenerCounts.get(type) ?? 0) - 1));
      }
    }

    dispatchEvent(event: MiniEvent): boolean {
      for (const cb of Array.from(docListeners.get(event.type) ?? [])) {
        cb(event);
      }
      return !event.defaultPrevented;
    }

    dispatchKeyDown(key: string): void {
      this.dispatchEvent(makeEvent("keydown", this.activeElement ?? this.body, { key }));
    }
  }

  const doc = new MiniDocument();
  const container = doc.createElement("div");
  doc.body.appendChild(container);

  const storage = {
    getItem: (key: string) => storageMap.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storageMap.set(key, String(value));
    },
    removeItem: (key: string) => {
      storageMap.delete(key);
    },
    clear: () => storageMap.clear(),
  };

  const win = {
    document: doc,
    location: { href: "https://jsonlee12138.com/" },
    innerWidth: options?.isMobile ? 390 : 1280,
    innerHeight: options?.isMobile ? 844 : 790,
    devicePixelRatio: 2,
    localStorage: storage,
    HTMLIFrameElement: class HTMLIFrameElement {},
    matchMedia: (query: string) => ({
      matches: query.includes("max-width: 767px") ? Boolean(options?.isMobile) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: (type: string, cb: (event: MiniEvent) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      const before = winListeners.get(type)!.size;
      winListeners.get(type)!.add(cb);
      if (winListeners.get(type)!.size > before) {
        winListenerCounts.set(type, (winListenerCounts.get(type) ?? 0) + 1);
      }
    },
    removeEventListener: (type: string, cb: (event: MiniEvent) => void) => {
      const removed = winListeners.get(type)?.delete(cb);
      if (removed) {
        winListenerCounts.set(type, Math.max(0, (winListenerCounts.get(type) ?? 0) - 1));
      }
    },
    dispatchEvent: (event: Event | MiniEvent) => {
      const mini = event as MiniEvent;
      for (const cb of Array.from(winListeners.get(mini.type) ?? [])) {
        cb(mini);
      }
      return true;
    },
  };
  doc.defaultView = win;

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", {
    clipboard: { writeText: clipboardWrite },
  });
  vi.stubGlobal("Node", MiniNode);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("HTMLElement", MiniElement);

  return {
    doc,
    container,
    win,
    storageMap,
    clipboardWrite,
    docListenerCounts,
    winListenerCounts,
    captureLog,
    makeEvent,
    MiniElement,
  };
}

describe("Mac OS 8/9 Menu Bar & OsStatusCluster contracts (P5-S3)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enforces OsStatusCluster singleton subscription, external cursor trigger, active app pill, and '--:--' SSR clock", () => {
    const source = readFileSync(resolve(root, "src/components/os/OsStatusCluster.tsx"), "utf8");
    const menuBarSource = readFileSync(resolve(root, "src/components/os/OsMenuBar.astro"), "utf8");

    expect(source).toContain("getPresenceClient()");
    expect(source).not.toContain("new WebSocket");
    expect(source).not.toContain(".start(");
    expect(source).toContain('data-cursor-panel-external-trigger="true"');
    expect(source).toContain("blog:cursors:toggle-panel");
    expect(CURSOR_PANEL_TOGGLE_EVENT).toBe("blog:cursors:toggle-panel");
    expect(INITIAL_OS_CLOCK).toBe("--:--");
    expect(formatOsClock(new Date(2026, 11, 5, 9, 4))).toBe("09:04");
    expect(formatOsClock(new Date(2026, 11, 5, 23, 59))).toBe("23:59");

    const messages = {
      ...pickNamespaceMessages("en", "common"),
      ...pickNamespaceMessages("en", "cursors"),
    };
    const ssrHtml = renderToStaticMarkup(
      createElement(OsStatusCluster, { messages, desktopMode: true }),
    );
    expect(ssrHtml).toContain('data-cursor-panel-external-trigger="true"');
    expect(ssrHtml).toContain(">--:--</time>");
    expect(ssrHtml).toContain("Everyday AI Ready");
    expect(ssrHtml).toContain('data-os-active-app="card"');
    expect(ssrHtml).toContain("JsonLee.card");

    expect(menuBarSource).toContain("os-menubar");
    expect(menuBarSource).toContain("h-[var(--os-menubar-h)]");
    expect(menuBarSource).toContain("<MacMenuBarInteractive");
    expect(menuBarSource).toContain('data-slot="replay-boot"');
    expect(menuBarSource).toContain('<slot name="replay-boot" />');
    expect(menuBarSource).toContain('aria-pressed="false"');
    expect(menuBarSource).toContain("data-theme-toggle");
  });

  it("drives MacMenuBarInteractive commands and symmetrically cleans up all global listeners on unmount (soft-nav zero leak)", () => {
    const env = createDesktopMiniDom();
    const receivedCommands: DesktopCommandDetail[] = [];
    env.win.addEventListener(DESKTOP_COMMAND_EVENT, (event) => {
      if (event.detail) {
        receivedCommands.push(event.detail as DesktopCommandDetail);
      }
    });

    const commonMessages = pickNamespaceMessages("en", "common");
    const reactRoot = createRoot(env.container as unknown as Element);

    act(() => {
      reactRoot.render(
        createElement(MacMenuBarInteractive, {
          messages: commonMessages,
          desktopMode: true,
          links: {
            home: "/",
            products: "/products",
            weekly: "/weekly",
            essays: "/essays",
            rss: "/rss.xml",
            siteUrl: "https://jsonlee12138.com",
            currentPageUrl: "https://jsonlee12138.com/",
          },
        }),
      );
    });

    // Global listeners bound while mounted
    expect(env.docListenerCounts.get("pointerdown")).toBe(1);
    expect(env.docListenerCounts.get("keydown")).toBe(1);
    expect(env.docListenerCounts.get("astro:before-swap")).toBe(1);
    expect(env.winListenerCounts.get(DESKTOP_STATE_EVENT)).toBe(1);

    // Open File menu -> trigger Open Products command
    const fileBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-trigger") === "file",
    );
    expect(fileBtn).not.toBeNull();
    act(() => {
      fileBtn!.click();
    });
    const openProductsBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-action") === "open-products",
    );
    expect(openProductsBtn).not.toBeNull();
    act(() => {
      openProductsBtn!.click();
    });
    expect(receivedCommands).toContainEqual({ type: "open-window", windowId: "products" });

    // Open View menu -> switch desktop wallpaper pattern
    const viewBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-trigger") === "view",
    );
    act(() => {
      viewBtn!.click();
    });
    const tealBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-pattern") === "teal-weave",
    );
    act(() => {
      tealBtn!.click();
    });
    expect(env.doc.documentElement.dataset.desktopPattern).toBe("teal-weave");
    expect(receivedCommands).toContainEqual({ type: "set-pattern", pattern: "teal-weave" });

    // Open Special menu -> switch to Graphite Night theme
    const specialBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-trigger") === "special",
    );
    act(() => {
      specialBtn!.click();
    });
    const darkThemeBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-theme") === "dark",
    );
    act(() => {
      darkThemeBtn!.click();
    });
    expect(env.doc.documentElement.dataset.theme).toBe("dark");
    expect(env.storageMap.get("blog:theme")).toBe("dark");

    // Brand link points directly to home without dropdown menu
    const homeLink = env.container.findFirst(
      (el) => el.getAttribute("data-mac-home-link") === "true",
    );
    expect(homeLink).not.toBeNull();
    expect(homeLink!.getAttribute("href")).toBe("/");
    expect(homeLink!.textContent).toContain("JsonLee12138");
    expect(
      env.container.findFirst((el) => el.getAttribute("data-mac-menu-trigger") === "apple"),
    ).toBeNull();

    // Open File menu -> Escape closes and restores focus to trigger
    act(() => {
      fileBtn!.click();
    });
    expect(
      env.container.findFirst((el) => el.getAttribute("data-mac-menu-dropdown") === "file"),
    ).not.toBeNull();
    act(() => {
      env.doc.dispatchKeyDown("Escape");
    });
    expect(
      env.container.findFirst((el) => el.getAttribute("data-mac-menu-dropdown") === "file"),
    ).toBeNull();
    expect(env.doc.activeElement).toBe(fileBtn);

    // Open Edit menu -> astro:before-swap closes dropdown cleanly
    const editBtn = env.container.findFirst(
      (el) => el.getAttribute("data-mac-menu-trigger") === "edit",
    );
    act(() => {
      editBtn!.click();
    });
    expect(
      env.container.findFirst((el) => el.getAttribute("data-mac-menu-dropdown") === "edit"),
    ).not.toBeNull();
    act(() => {
      env.doc.dispatchEvent(env.makeEvent("astro:before-swap", env.doc));
    });
    expect(
      env.container.findFirst((el) => el.getAttribute("data-mac-menu-dropdown") === "edit"),
    ).toBeNull();

    // Unmount symmetrically removes EVERY global listener (0 leaks!)
    act(() => {
      reactRoot.unmount();
    });
    expect(env.docListenerCounts.get("pointerdown")).toBe(0);
    expect(env.docListenerCounts.get("keydown")).toBe(0);
    expect(env.docListenerCounts.get("astro:before-swap")).toBe(0);
    expect(env.winListenerCounts.get(DESKTOP_STATE_EVENT)).toBe(0);
  });
});

describe("MacWindowFrame red-team guardrails: pure left/top, zero stopPropagation, Escape revert, WindowShade unmount", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enforces pure left/top shell (no transform/will-change/isolation), preserves window pointermove bubbling, reverts on Escape, and unmounts shaded body", () => {
    const frameSource = readFileSync(
      resolve(root, "src/components/desktop/MacWindowFrame.tsx"),
      "utf8",
    );
    expect(frameSource).not.toContain("stopPropagation");
    expect(frameSource).not.toContain("will-change");
    expect(frameSource).not.toContain("willChange");
    expect(frameSource).not.toContain("isolation");
    expect(frameSource).not.toMatch(/\btransform\s*:/);

    const env = createDesktopMiniDom();
    const initial = createInitialDesktopState({ width: 1280, height: 760 });
    const cardWindow = initial.windows.card;

    const moves: Array<[number, number]> = [];
    const resizes: Array<[number, number]> = [];
    const dragStates: boolean[] = [];
    let windowPointerMoveCount = 0;

    env.win.addEventListener("pointermove", () => {
      windowPointerMoveCount += 1;
    });

    const reactRoot = createRoot(env.container as unknown as Element);

    const renderFrame = (isShaded = false) => {
      act(() => {
        reactRoot.render(
          createElement(
            MacWindowFrame,
            {
              windowState: { ...cardWindow, isShaded },
              isFocused: true,
              title: "JsonLee.card",
              cursorSection: "card",
              variant: "translucent-card",
              labels: {
                close: "Close JsonLee.card",
                shade: "Collapse JsonLee.card",
                unshade: "Expand JsonLee.card",
                zoom: "Zoom JsonLee.card",
                restore: "Restore JsonLee.card",
                resize: "Resize JsonLee.card",
              },
              onFocus: () => {},
              onClose: () => {},
              onToggleShade: () => {},
              onToggleZoom: () => {},
              onMove: (_id, x, y) => moves.push([x, y]),
              onResize: (_id, w, h) => resizes.push([w, h]),
              onDragStateChange: (_id, dragging) => dragStates.push(dragging),
            },
            createElement("div", { "data-inner-probe": "alive" }, "Card Viewport"),
          ),
        );
      });
    };

    renderFrame(false);

    const section = env.container.findFirst((el) => el.getAttribute("data-mac-window") === "card");
    expect(section).not.toBeNull();
    expect(section!.style.left).toBe(`${cardWindow.rect.x}px`);
    expect(section!.style.top).toBe(`${cardWindow.rect.y}px`);
    expect(section!.style.width).toBe(`${cardWindow.rect.width}px`);
    expect(section!.style.backgroundColor).toBe("transparent");
    expect(section!.style.transform).toBeUndefined();
    expect(section!.style.willChange).toBeUndefined();
    expect(section!.style.isolation).toBeUndefined();
    expect(section!.style.filter).toBeUndefined();
    expect(section!.getAttribute("data-cursor-section")).toBe("card");

    const titlebar = env.container.findFirst(
      (el) => el.getAttribute("data-window-titlebar") === "card",
    );
    expect(titlebar).not.toBeNull();

    // 1. Drag titlebar -> pointermove MUST bubble to window without stopPropagation -> Escape cancels & restores origin
    const downEvent = env.makeEvent("pointerdown", titlebar, {
      button: 0,
      pointerId: 7,
      clientX: 200,
      clientY: 120,
    });
    act(() => {
      titlebar!.dispatchEvent(downEvent);
    });
    expect(downEvent.propagationStopped).toBe(false);
    expect(dragStates).toEqual([true]);
    expect(env.captureLog).toContainEqual({ action: "set", pointerId: 7 });

    const moveEvent = env.makeEvent("pointermove", titlebar, {
      pointerId: 7,
      clientX: 280,
      clientY: 190,
    });
    act(() => {
      titlebar!.dispatchEvent(moveEvent);
    });
    expect(moveEvent.propagationStopped).toBe(false);
    expect(windowPointerMoveCount).toBe(1);
    expect(moves[0]).toEqual([cardWindow.rect.x + 80, cardWindow.rect.y + 70]);

    // Escape cancels drag, releases capture, unfreezes drag state, and restores origin rect
    act(() => {
      env.doc.dispatchKeyDown("Escape");
    });
    expect(env.captureLog).toContainEqual({ action: "release", pointerId: 7 });
    expect(dragStates).toEqual([true, false]);
    expect(moves[moves.length - 1]).toEqual([cardWindow.rect.x, cardWindow.rect.y]);

    // 2. Resize grow box -> pointermove bubbles to window -> Escape restores origin width/height
    const resizeBtn = env.container.findFirst(
      (el) => el.getAttribute("data-window-resize") === "card",
    );
    expect(resizeBtn).not.toBeNull();
    act(() => {
      resizeBtn!.dispatchEvent(
        env.makeEvent("pointerdown", resizeBtn, {
          button: 0,
          pointerId: 9,
          clientX: 600,
          clientY: 400,
        }),
      );
    });
    const resizeMove = env.makeEvent("pointermove", resizeBtn, {
      pointerId: 9,
      clientX: 660,
      clientY: 450,
    });
    act(() => {
      resizeBtn!.dispatchEvent(resizeMove);
    });
    expect(resizeMove.propagationStopped).toBe(false);
    expect(windowPointerMoveCount).toBe(2);
    expect(resizes[0]).toEqual([cardWindow.rect.width + 60, cardWindow.rect.height + 50]);

    act(() => {
      env.doc.dispatchKeyDown("Escape");
    });
    expect(env.captureLog).toContainEqual({ action: "release", pointerId: 9 });
    expect(resizes[resizes.length - 1]).toEqual([cardWindow.rect.width, cardWindow.rect.height]);

    // 3. WindowShade (isShaded=true) MUST completely unmount body and inner nodes
    expect(
      env.container.findFirst((el) => el.getAttribute("data-inner-probe") === "alive"),
    ).not.toBeNull();
    renderFrame(true);
    expect(
      env.container.findFirst((el) => el.getAttribute("data-window-body") === "card"),
    ).toBeNull();
    expect(
      env.container.findFirst((el) => el.getAttribute("data-inner-probe") === "alive"),
    ).toBeNull();
    expect(
      env.container.findFirst((el) => el.getAttribute("data-window-resize") === "card"),
    ).toBeNull();

    act(() => {
      reactRoot.unmount();
    });
  });
});

describe("MacDesktopWorkspace translucent card, Finder views, Trash Portal dialog, and mobile fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("mounts translucent JsonLee.card, real Finder deep links, Icon/List views, 5 RSS feeds, and Portal Trash alertdialog", () => {
    const env = createDesktopMiniDom({ isMobile: false });
    const homeMessages = pickNamespaceMessages("en", "home");
    const commonMessages = pickNamespaceMessages("en", "common");
    const cardMessages = pickNamespaceMessages("en", "card");

    const reactRoot = createRoot(env.container as unknown as Element);
    act(() => {
      reactRoot.render(
        createElement(MacDesktopWorkspace, {
          catalog: SAMPLE_CATALOG,
          homeMessages,
          commonMessages,
          cardMessages,
        }),
      );
    });

    // Desktop stage active with translucent-card window & BusinessCard mounted
    const cardWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "card",
    );
    expect(cardWindow).not.toBeNull();
    expect(cardWindow!.getAttribute("data-window-variant")).toBe("translucent-card");
    expect(cardWindow!.getAttribute("data-focused")).toBe("true");
    expect(cardWindow!.style.backgroundColor).toBe("transparent");

    const cardBody = env.container.findFirst(
      (el) => el.getAttribute("data-window-body") === "card",
    );
    expect(cardBody?.className).toContain("mac-window-body--transparent");

    const businessCard = env.container.findFirst(
      (el) => el.getAttribute("data-business-card") === "true",
    );
    expect(businessCard).not.toBeNull();

    // Macintosh HD window open by default with Finder view toggle
    const finderWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "finder",
    );
    expect(finderWindow).not.toBeNull();
    expect(
      finderWindow!.findFirst((el) => el.getAttribute("data-finder-mode") === "icons"),
    ).not.toBeNull();

    // Switch Finder to List View via toolbar button
    const listBtn = finderWindow!.findFirst(
      (el) => el.getAttribute("data-finder-view-btn") === "list",
    );
    act(() => {
      listBtn!.click();
    });
    expect(
      finderWindow!.findFirst((el) => el.getAttribute("data-finder-mode") === "list"),
    ).not.toBeNull();

    // Products, Weekly, and Essays windows are open by default with real deep links
    const initialProductsWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "products",
    );
    expect(initialProductsWindow).not.toBeNull();
    expect(
      initialProductsWindow!.findFirst(
        (el) => el.tagName === "A" && el.getAttribute("href") === "/products/ruum",
      ),
    ).not.toBeNull();

    const initialWeeklyWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "weekly",
    );
    expect(initialWeeklyWindow).not.toBeNull();
    expect(
      initialWeeklyWindow!.findFirst(
        (el) => el.tagName === "A" && el.getAttribute("href") === "/weekly/001-everyday-ai-tools",
      ),
    ).not.toBeNull();

    const initialEssaysWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "essays",
    );
    expect(initialEssaysWindow).not.toBeNull();
    expect(
      initialEssaysWindow!.findFirst(
        (el) => el.tagName === "A" && el.getAttribute("href") === "/essays/quiet-everyday-ai",
      ),
    ).not.toBeNull();

    // Click Products desktop icon -> selects icon and focuses Products window with /products/ruum link
    const productsIcon = env.container.findFirst(
      (el) => el.getAttribute("data-desktop-icon") === "products",
    );
    act(() => {
      productsIcon!.click();
    });
    expect(productsIcon!.getAttribute("data-selected")).toBe("true");
    const productsWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "products",
    );
    expect(productsWindow).not.toBeNull();
    expect(productsWindow!.getAttribute("data-focused")).toBe("true");
    expect(
      productsWindow!.findFirst(
        (el) => el.tagName === "A" && el.getAttribute("href") === "/products/ruum",
      ),
    ).not.toBeNull();

    // Dispatch show-about -> About JsonOS window shows all 5 RSS feeds
    act(() => {
      dispatchDesktopCommand({ type: "show-about" }, env.win);
    });
    const aboutWindow = env.container.findFirst(
      (el) => el.getAttribute("data-mac-window") === "about",
    );
    expect(aboutWindow).not.toBeNull();
    for (const feedPath of [
      "/rss.xml",
      "/en/rss.xml",
      "/zh/rss.xml",
      "/weekly/rss.xml",
      "/zh/weekly/rss.xml",
    ]) {
      expect(
        aboutWindow!.findFirst((el) => el.tagName === "A" && el.getAttribute("href") === feedPath),
      ).not.toBeNull();
    }

    // Click Trash icon -> mounts Portal role="alertdialog" aria-modal="true" into document.body
    const trashIcon = env.container.findFirst(
      (el) => el.getAttribute("data-desktop-icon") === "trash",
    );
    act(() => {
      trashIcon!.click();
    });
    const trashDialog = env.doc.body.findFirst(
      (el) => el.getAttribute("data-mac-trash-dialog") === "true",
    );
    expect(trashDialog).not.toBeNull();
    expect(trashDialog!.getAttribute("role")).toBe("alertdialog");
    expect(trashDialog!.getAttribute("aria-modal")).toBe("true");

    // Escape closes Trash dialog and restores focus to Trash icon
    act(() => {
      env.doc.dispatchKeyDown("Escape");
    });
    expect(
      env.doc.body.findFirst((el) => el.getAttribute("data-mac-trash-dialog") === "true"),
    ).toBeNull();
    expect(env.doc.activeElement).toBe(trashIcon);

    act(() => {
      reactRoot.unmount();
    });
  });

  it("switches to zero-overflow single-window touch workbench on mobile (< 768px) with JsonLee.card active by default", () => {
    const env = createDesktopMiniDom({ isMobile: true });
    const homeMessages = pickNamespaceMessages("en", "home");
    const commonMessages = pickNamespaceMessages("en", "common");
    const cardMessages = pickNamespaceMessages("en", "card");

    const reactRoot = createRoot(env.container as unknown as Element);
    act(() => {
      reactRoot.render(
        createElement(MacDesktopWorkspace, {
          catalog: SAMPLE_CATALOG,
          homeMessages,
          commonMessages,
          cardMessages,
        }),
      );
    });

    // Overlapping desktop stage is unmounted; mobile single-window workbench is active
    expect(
      env.container.findFirst((el) => el.getAttribute("data-desktop-stage") === "true"),
    ).toBeNull();
    const mobileRoot = env.container.findFirst(
      (el) => el.getAttribute("data-mobile-desktop") === "true",
    );
    expect(mobileRoot).not.toBeNull();
    expect(mobileRoot!.getAttribute("data-mobile-active-window")).toBe("card");
    expect(
      mobileRoot!.findFirst((el) => el.getAttribute("data-business-card") === "true"),
    ).not.toBeNull();

    // Tap Products tab -> switches single active window to Products with real links
    const productsTab = mobileRoot!.findFirst(
      (el) => el.getAttribute("data-mobile-tab") === "products",
    );
    act(() => {
      productsTab!.click();
    });
    expect(mobileRoot!.getAttribute("data-mobile-active-window")).toBe("products");
    expect(
      mobileRoot!.findFirst(
        (el) => el.tagName === "A" && el.getAttribute("href") === "/products/ruum",
      ),
    ).not.toBeNull();

    act(() => {
      reactRoot.unmount();
    });
  });
});

describe("P5-S3 BaseLayout desktopMode, P4 legacy cleanup, x18n parity, and zero-glare hygiene gates", () => {
  it("removes P4 legacy files and enforces BaseLayout desktopMode stacking + zero P4 chapter/grid residue", () => {
    expect(existsSync(resolve(root, "src/components/os/RomanChapterNav.tsx"))).toBe(false);
    expect(existsSync(resolve(root, "src/components/os/EditorialGridBackdrop.astro"))).toBe(false);
    expect(existsSync(resolve(root, "public/images/atelier/atelier-sketch-hero.webp"))).toBe(false);
    expect(existsSync(resolve(root, "tests/editorial-os.test.ts"))).toBe(false);

    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");
    const homeLanding = readFileSync(resolve(root, "src/components/HomeLanding.astro"), "utf8");
    const enIndex = readFileSync(resolve(root, "src/pages/index.astro"), "utf8");
    const zhIndex = readFileSync(resolve(root, "src/pages/zh/index.astro"), "utf8");

    expect(baseLayout).not.toContain("RomanChapterNav");
    expect(baseLayout).not.toContain("EditorialGridBackdrop");
    expect(baseLayout).not.toContain("fullBleed");
    expect(baseLayout).not.toContain("chapters");
    expect(baseLayout).toContain("quietMode?: boolean");
    expect(baseLayout).toContain("desktopMode?: boolean");
    expect(baseLayout).toContain("desktopMode={desktopMode}");
    expect(baseLayout).toContain("<CrtBootOverlay");
    expect(baseLayout).toContain("client:load");
    expect(baseLayout).toContain('transition:persist="crt-boot-overlay"');
    expect(baseLayout).toContain('<ReplayBootButton slot="replay-boot"');
    expect(baseLayout).toContain('transition:persist="cursor-layer"');

    const desktopMainBranch = baseLayout.match(/const mainClasses = desktopMode\s*\?\s*"([^"]+)"/);
    expect(desktopMainBranch).not.toBeNull();
    expect(desktopMainBranch?.[1]).not.toMatch(/\bz-\d+\b/);
    expect(desktopMainBranch?.[1]).not.toContain("isolate");

    for (const indexSource of [enIndex, zhIndex]) {
      expect(indexSource).toContain("desktopMode={true}");
      expect(indexSource).not.toContain("chapters");
      expect(indexSource).not.toContain("fullBleed");
    }

    expect(homeLanding).toContain("<MacDesktopWorkspace");
    expect(homeLanding).toContain("mac-desktop-surface");
    expect(homeLanding).toContain("<h1>");
    expect(homeLanding).not.toContain("atelier-sketch-hero");
    expect(homeLanding).not.toContain("editorial-theater");
  });

  it("removes deprecated P4 i18n keys while preserving home.hero.status and bans mirror-*/via-white/30/backdrop-filter", () => {
    expect("chapterIndexLabel" in enCommon.os).toBe(false);
    expect("chapterIndexLabel" in zhCommon.os).toBe(false);
    expect("chapters" in enHome).toBe(false);
    expect("chapters" in zhHome).toBe(false);
    expect("theater" in enHome).toBe(false);
    expect("theater" in zhHome).toBe(false);
    expect("atelierAlt" in enHome.hero).toBe(false);
    expect("atelierAlt" in zhHome.hero).toBe(false);
    expect(enHome.hero.status).toBeTruthy();
    expect(zhHome.hero.status).toBeTruthy();

    for (const relPath of S3_TOUCHED_SOURCES) {
      const source = readFileSync(resolve(root, relPath), "utf8");
      expect(source, `${relPath} must not contain legacy mirror-* classes`).not.toMatch(
        /\bmirror-[a-z-]+/,
      );
      expect(source, `${relPath} must not contain via-white/30`).not.toContain("via-white/30");
      expect(source, `${relPath} must not contain backdrop-filter`).not.toContain(
        "backdrop-filter",
      );
      expect(source, `${relPath} must not contain backdrop-blur`).not.toContain("backdrop-blur");
    }
  });
});
