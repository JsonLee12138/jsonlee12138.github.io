import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BusinessCard } from "../src/components/card/BusinessCard";
import {
  CARD_ICON_PRESETS,
  CardAvatarPresetSvg,
  CardIcon,
  findCardIconPreset,
} from "../src/components/card/CardIcons";
import {
  CARD_CHIP_SIZE_CLASSES,
  CARD_CUSTOM_BG_MIN_DIM,
  CARD_CUSTOM_BG_MIN_INNER_GLASS,
  CARD_DARK_MIN_ALPHA,
  CARD_LIGHT_MIN_ALPHA,
  clampCardAppearance,
  formatPrivacySafeChipLabel,
  resolveCardDensityLayout,
  resolveSurfaceTone,
  safeCardImageSrc,
  safeCardUrl,
  sanitizeEmail,
  sanitizePhone,
} from "../src/components/card/card-layout";
import {
  computeQrMatrix,
  drawDeterministicQr,
  drawRoundedRect,
  type QrCanvas2DContext,
  type QrCanvasTarget,
} from "../src/components/card/qr-canvas";
import {
  CARD_AVATAR_PRESETS,
  CARD_ICON_KEYS,
  DEFAULT_CARD_APPEARANCE,
  DEFAULT_OWNER_BUSINESS_CARD,
  type BusinessCardItem,
} from "../src/data/business-card";
import { pickNamespaceMessages } from "../src/i18n";
import enCard from "../src/locales/en/card.json";
import zhCard from "../src/locales/zh/card.json";
import unoConfig from "../uno.config";

const root = resolve(import.meta.dirname, "..");

function makeItems(count: number): BusinessCardItem[] {
  return Array.from({ length: count }, (_, idx) => {
    const key = CARD_ICON_KEYS[idx % CARD_ICON_KEYS.length]!;
    return {
      id: `item-${idx + 1}`,
      icon: key,
      label: `Channel ${idx + 1}`,
      action: idx % 3 === 0 ? "qr" : idx % 3 === 1 ? "copy" : "link",
      handle: `secret_handle_${idx + 1}`,
      url: `https://example.com/${idx + 1}`,
      hint: `Hint ${idx + 1}`,
    };
  });
}

function relativeLuminance(r: number, g: number, b: number): number {
  const linearize = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatioRgb(fg: [number, number, number], bg: [number, number, number]): number {
  const l1 = relativeLuminance(fg[0], fg[1], fg[2]);
  const l2 = relativeLuminance(bg[0], bg[1], bg[2]);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function compositeAlpha(
  fg: [number, number, number],
  alpha: number,
  backdrop: [number, number, number],
): [number, number, number] {
  return [
    fg[0] * alpha + backdrop[0] * (1 - alpha),
    fg[1] * alpha + backdrop[1] * (1 - alpha),
    fg[2] * alpha + backdrop[2] * (1 - alpha),
  ];
}

function createSpyCanvasContext() {
  const ops: string[] = [];
  const ctx: QrCanvas2DContext = {
    fillStyle: "#000000",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    scale(x, y) {
      ops.push(`scale(${x},${y})`);
    },
    fillRect(x, y, w, h) {
      ops.push(`fillRect(${x},${y},${w},${h})`);
    },
    beginPath() {
      ops.push("beginPath");
    },
    moveTo(x, y) {
      ops.push(`moveTo(${x},${y})`);
    },
    lineTo(x, y) {
      ops.push(`lineTo(${x},${y})`);
    },
    arcTo(x1, y1, x2, y2, r) {
      ops.push(`arcTo(${x1},${y1},${x2},${y2},${r})`);
    },
    closePath() {
      ops.push("closePath");
    },
    fill() {
      ops.push(`fill(${ctx.fillStyle})`);
    },
    fillText(text, x, y) {
      ops.push(`fillText(${text},${x},${y})`);
    },
  };
  return { ctx, ops };
}

interface MiniEvent {
  type: string;
  target: unknown;
  currentTarget: unknown;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  button?: number;
  clientX?: number;
  clientY?: number;
  key?: string;
  propagationStopped: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

function createMiniDomEnv(options?: {
  reducedMotion?: boolean;
  clipboardWrite?: ReturnType<typeof vi.fn>;
}) {
  const canvasContexts: ReturnType<typeof createSpyCanvasContext>[] = [];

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
    download = "";
    width = 196;
    height = 196;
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
    }

    addEventListener(type: string, cb: (event: MiniEvent) => void): void {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(cb);
    }

    removeEventListener(type: string, cb: (event: MiniEvent) => void): void {
      this.listeners.get(type)?.delete(cb);
    }

    dispatchEvent(event: MiniEvent): boolean {
      const chain: Array<MiniElement | MiniDocument> = [this];
      let cur: MiniNode | null = this.parentNode;
      while (cur) {
        if (cur instanceof MiniElement) {
          chain.push(cur);
        }
        cur = cur.parentNode;
      }
      chain.push(this.ownerDocument);

      for (const node of chain) {
        if (event.propagationStopped) break;
        event.currentTarget = node;
        if (node instanceof MiniElement) {
          for (const cb of node.listeners.get(event.type) ?? []) {
            cb(event);
          }
        } else {
          for (const cb of node.docListeners.get(event.type) ?? []) {
            cb(event);
          }
        }
        if (!event.bubbles) break;
      }
      return !event.defaultPrevented;
    }

    click(): void {
      const event: MiniEvent = {
        type: "click",
        target: this,
        currentTarget: this,
        bubbles: true,
        cancelable: true,
        defaultPrevented: false,
        button: 0,
        propagationStopped: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.propagationStopped = true;
        },
      };
      this.dispatchEvent(event);
    }

    focus(): void {
      this.ownerDocument.activeElement = this;
    }

    select(): void {}

    getBoundingClientRect() {
      return {
        left: 100,
        top: 100,
        width: 450,
        height: 270,
        right: 550,
        bottom: 370,
      };
    }

    getContext(contextId: string): QrCanvas2DContext | null {
      if (this.tagName !== "CANVAS" || contextId !== "2d") {
        return null;
      }
      const spy = createSpyCanvasContext();
      canvasContexts.push(spy);
      return spy.ctx;
    }

    toDataURL(): string {
      return "data:image/png;base64,iVBORw0KGgo=";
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

  class MiniDocument {
    nodeType = 9;
    documentElement: MiniElement;
    body: MiniElement;
    head: MiniElement;
    activeElement: MiniElement | null = null;
    defaultView: unknown = null;
    docListeners = new Map<string, Set<(event: MiniEvent) => void>>();

    constructor() {
      this.documentElement = new MiniElement("html", this);
      this.documentElement.dataset.theme = "dark";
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

    addEventListener(type: string, cb: (event: MiniEvent) => void): void {
      if (!this.docListeners.has(type)) this.docListeners.set(type, new Set());
      this.docListeners.get(type)!.add(cb);
    }

    removeEventListener(type: string, cb: (event: MiniEvent) => void): void {
      this.docListeners.get(type)?.delete(cb);
    }

    dispatchKeyDown(key: string): void {
      const event: MiniEvent = {
        type: "keydown",
        key,
        target: this.activeElement ?? this.body,
        currentTarget: this,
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
      };
      for (const cb of this.docListeners.get("keydown") ?? []) {
        cb(event);
      }
    }
  }

  const doc = new MiniDocument();
  const container = doc.createElement("div");
  const clipboardWrite = options?.clipboardWrite ?? vi.fn().mockResolvedValue(undefined);

  const win = {
    document: doc,
    devicePixelRatio: 2,
    HTMLIFrameElement: class HTMLIFrameElement {},
    matchMedia: (query: string) => ({
      matches: Boolean(options?.reducedMotion) && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  doc.defaultView = win;

  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", {
    clipboard: { writeText: clipboardWrite },
  });
  vi.stubGlobal("Node", MiniNode);
  vi.stubGlobal("Element", MiniElement);
  vi.stubGlobal("HTMLElement", MiniElement);

  return { doc, container, win, clipboardWrite, canvasContexts, MiniElement };
}

describe("Business Card Layout B density engine & scale presets", () => {
  it("resolves all four density tiers (0 / 3 / 8 / 9 / 14 / 18 / 22 / 35) with exact Layout B classes", () => {
    // Tier 1: Empty (0 items)
    const t0 = resolveCardDensityLayout(0, "standard");
    expect(t0.tier).toBe("empty");
    expect(t0.layoutMode).toBe("centered");
    expect(t0.avatarSizeClass).toBe("w-[66px] h-[66px]");
    expect(t0.contactPlacement).toBe("centered");
    expect(t0.contactButtonSizeClass).toBe("w-[38px] h-[38px] rounded-xl");
    expect(t0.scrollable).toBe(false);

    const t0Real = resolveCardDensityLayout(0, "real");
    expect(t0Real.widthClass).toBe("max-w-[360px]");
    expect(t0Real.avatarSizeClass).toBe("w-14 h-14");

    // Tier 2: Sparse (1-5 items)
    const t3 = resolveCardDensityLayout(3, "standard");
    expect(t3.tier).toBe("sparse");
    expect(t3.layoutMode).toBe("centered");
    expect(t3.contactPlacement).toBe("corner");
    expect(t3.dividerClass).toBe("w-10 h-px my-3 mx-auto");
    expect(t3.chipVariant).toBe("lg");
    expect(CARD_CHIP_SIZE_CLASSES[t3.chipVariant].boxClass).toBe("w-10 h-10 rounded-[13px]");
    expect(t3.itemsWrapClass).toBe("flex items-center justify-center gap-3 flex-wrap");
    expect(t3.scrollable).toBe(false);

    // Tier 3: Standard (6-9 items)
    const t8 = resolveCardDensityLayout(8, "standard");
    expect(t8.tier).toBe("standard");
    expect(t8.layoutMode).toBe("horizontal");
    expect(t8.dividerClass).toBe("w-full h-px my-4");
    expect(t8.chipVariant).toBe("lg");
    expect(t8.itemsWrapClass).toContain("gap-3");
    expect(t8.itemsWrapClass).not.toContain("overflow-y-auto");
    expect(t8.scrollable).toBe(false);

    const t9 = resolveCardDensityLayout(9, "standard");
    expect(t9.tier).toBe("standard");
    expect(t9.chipVariant).toBe("md-lg");
    expect(t9.itemsWrapClass).toContain("gap-2");
    expect(t9.scrollable).toBe(false);

    // Tier 4a: Rich 10-16 (two-rows-airy)
    const t14 = resolveCardDensityLayout(14, "standard");
    expect(t14.tier).toBe("rich");
    expect(t14.subtier).toBe("two-rows-airy");
    expect(t14.dividerClass).toBe("w-full h-px my-4");
    expect(t14.itemsWrapClass).toBe("flex flex-wrap items-center gap-3");
    expect(t14.chipVariant).toBe("lg");
    expect(t14.scrollable).toBe(false);

    // Tier 4b: Rich 17-20 (two-rows-compressed)
    const t18 = resolveCardDensityLayout(18, "standard");
    expect(t18.tier).toBe("rich");
    expect(t18.subtier).toBe("two-rows-compressed");
    expect(t18.dividerClass).toBe("w-full h-px my-3.5");
    expect(t18.itemsWrapClass).toBe("flex flex-wrap items-center gap-x-1.5 gap-y-2");
    expect(t18.chipVariant).toBe("sm-md");
    expect(t18.scrollable).toBe(false);

    // Tier 4c: Rich 21-33 (three-rows-compressed, zero scrollbar)
    const t22 = resolveCardDensityLayout(22, "standard");
    expect(t22.tier).toBe("rich");
    expect(t22.subtier).toBe("three-rows-compressed");
    expect(t22.dividerClass).toBe("w-full h-px my-3");
    expect(t22.itemsWrapClass).toBe("flex flex-wrap items-center gap-1.5");
    expect(t22.itemsWrapClass).not.toContain("overflow-y-auto");
    expect(t22.chipVariant).toBe("xs");
    expect(t22.scrollable).toBe(false);

    // Tier 4d: Rich >33 (overflow-scroll with hidden scrollbar)
    const t35 = resolveCardDensityLayout(35, "large");
    expect(t35.tier).toBe("rich");
    expect(t35.subtier).toBe("overflow-scroll");
    expect(t35.widthClass).toBe("max-w-[510px]");
    expect(t35.itemsWrapClass).toBe(
      "flex flex-wrap items-center gap-1.5 max-h-[118px] overflow-y-auto no-scrollbar",
    );
    expect(t35.scrollable).toBe(true);
  });
});

describe("WCAG AA frosted glass contrast floors & surface tone clamping", () => {
  it("clamps dark glass opacity >= 0.48 (default 0.56) and proves >= 4.5:1 AA contrast over dark surfaces", () => {
    const defDark = clampCardAppearance({ surfaceTone: "dark" });
    expect(defDark.cardAlpha).toBe(0.56);
    expect(defDark.cardBaseBg).toBe("rgba(18, 22, 31, 0.56)");

    for (const rawOpacity of [0, 12, 42, 47]) {
      const clamped = clampCardAppearance({ surfaceTone: "dark", cardOpacity: rawOpacity });
      expect(clamped.cardAlpha).toBeGreaterThanOrEqual(CARD_DARK_MIN_ALPHA);
      expect(clamped.cardAlpha).toBe(0.48);
    }

    // Worst-case dark desktop surface (#1f2229) under dark matte frosted glass alpha=0.48
    const bgOverDarkFloor = compositeAlpha([18, 22, 31], CARD_DARK_MIN_ALPHA, [31, 34, 41]);
    const titleRatioFloor = contrastRatioRgb([255, 255, 255], bgOverDarkFloor);
    const subtitleRatioFloor = contrastRatioRgb([244, 244, 245], bgOverDarkFloor); // text-zinc-100
    const mutedRatioFloor = contrastRatioRgb([212, 212, 216], bgOverDarkFloor); // text-zinc-300
    expect(titleRatioFloor).toBeGreaterThanOrEqual(14);
    expect(subtitleRatioFloor).toBeGreaterThanOrEqual(12);
    expect(mutedRatioFloor).toBeGreaterThanOrEqual(9);
  });

  it("clamps light glass opacity >= 0.48 (default 0.56) and proves >= 4.5:1 AA contrast over desktop wallpapers", () => {
    const defLight = clampCardAppearance({ surfaceTone: "light" });
    expect(defLight.cardAlpha).toBe(0.56);
    expect(defLight.cardBaseBg).toBe("rgba(255, 255, 255, 0.56)");

    for (const rawOpacity of [0, 20, 42, 47]) {
      const clamped = clampCardAppearance({ surfaceTone: "light", cardOpacity: rawOpacity });
      expect(clamped.cardAlpha).toBeGreaterThanOrEqual(CARD_LIGHT_MIN_ALPHA);
      expect(clamped.cardAlpha).toBe(0.48);
    }

    // Light frosted glass over desktop wallpapers (#4b7a7c teal-weave & #5a6d9a periwinkle) at alpha=0.48
    for (const wallpaper of [
      [75, 122, 124] as [number, number, number],
      [90, 109, 154] as [number, number, number],
    ]) {
      const bgFloor = compositeAlpha([255, 255, 255], CARD_LIGHT_MIN_ALPHA, wallpaper);
      const titleRatio = contrastRatioRgb([9, 9, 11], bgFloor); // text-zinc-950
      const subtitleRatio = contrastRatioRgb([39, 39, 42], bgFloor); // text-zinc-800
      const mutedRatio = contrastRatioRgb([63, 63, 70], bgFloor); // text-zinc-700
      expect(titleRatio).toBeGreaterThanOrEqual(8.5);
      expect(subtitleRatio).toBeGreaterThanOrEqual(6.5);
      expect(mutedRatio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("clamps custom background photo dim >= 44% and innerGlassOpacity >= 58% with guard-dark-text", () => {
    const clamped = clampCardAppearance({
      cardCustomBg: "https://example.com/photo.jpg",
      cardBgDim: 5,
      innerGlassOpacity: 10,
      cardOpacity: 10,
    });
    expect(clamped.hasCustomBg).toBe(true);
    expect(clamped.cardBgDim).toBe(CARD_CUSTOM_BG_MIN_DIM);
    expect(clamped.innerGlassOpacity).toBe(CARD_CUSTOM_BG_MIN_INNER_GLASS);
    expect(clamped.guardClass).toBe("guard-dark-text");
    expect(clamped.useLightText).toBe(true);
  });

  it("maps surfaceTone='auto' cleanly against documentTheme", () => {
    expect(resolveSurfaceTone("auto", "light")).toBe("light");
    expect(resolveSurfaceTone("auto", "dark")).toBe("dark");
    expect(resolveSurfaceTone("auto", undefined)).toBe("dark");
    expect(resolveSurfaceTone("dark", "light")).toBe("dark");
    expect(resolveSurfaceTone("light", "dark")).toBe("light");
  });
});

describe("URL security guard, 23 SVG icons, 4 unique-ID avatars & owner config", () => {
  it("allows http/https/mailto/tel and blocks javascript/data/vbscript/control-char bypasses", () => {
    expect(safeCardUrl("https://github.com/JsonLee12138")).toBe("https://github.com/JsonLee12138");
    expect(safeCardUrl("http://example.com/card")).toBe("http://example.com/card");
    expect(safeCardUrl("mailto:hello@example.com")).toBe("mailto:hello@example.com");
    expect(safeCardUrl("tel:+1234567890")).toBe("tel:+1234567890");

    expect(safeCardUrl("javascript:alert(1)")).toBe("#");
    expect(safeCardUrl("JAVASCRIPT:void(0)")).toBe("#");
    expect(safeCardUrl("  java\tscript:alert(1)")).toBe("#");
    expect(safeCardUrl("data:text/html,<script>alert(1)</script>")).toBe("#");
    expect(safeCardUrl("vbscript:msgbox(1)")).toBe("#");
    expect(safeCardUrl("file:///etc/passwd")).toBe("#");
    expect(safeCardUrl("//evil.example.com")).toBe("#");
    expect(safeCardUrl("")).toBe("#");

    expect(safeCardImageSrc("https://jsonlee12138.com/qr.png")).toBe(
      "https://jsonlee12138.com/qr.png",
    );
    expect(safeCardImageSrc("data:image/png;base64,iVBORw0KGgo=")).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
    expect(safeCardImageSrc("data:image/svg+xml;base64,PHN2Zz4=")).toBe("");
    expect(safeCardImageSrc("javascript:alert(1)")).toBe("");
  });

  it("includes all 23 built-in SVG icons and 4 avatar presets with collision-free gradient IDs", () => {
    expect(CARD_ICON_KEYS).toHaveLength(23);
    expect(CARD_ICON_PRESETS).toHaveLength(23);
    expect(CARD_AVATAR_PRESETS).toHaveLength(4);

    for (const iconKey of CARD_ICON_KEYS) {
      const preset = findCardIconPreset(iconKey);
      expect(preset.key).toBe(iconKey);
      const svg = renderToStaticMarkup(createElement(CardIcon, { icon: iconKey }));
      expect(svg).toContain("<svg");
      expect(svg).not.toContain("http://");
      expect(svg).not.toContain("https://");
    }

    // Two simultaneous av1 instances must generate distinct linearGradient IDs
    const pairHtml = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(CardAvatarPresetSvg, { preset: "av1" }),
        createElement(CardAvatarPresetSvg, { preset: "av1" }),
      ),
    );
    const ids = Array.from(pairHtml.matchAll(/<linearGradient id="([^"]+)"/g), (m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);

    for (const preset of CARD_AVATAR_PRESETS) {
      const svg = renderToStaticMarkup(createElement(CardAvatarPresetSvg, { preset }));
      expect(svg).toContain("<svg");
    }
  });

  it("pre-populates verified public owner profile without fabricating phone, WeChat, or city", () => {
    const { profile, appearance, items } = DEFAULT_OWNER_BUSINESS_CARD;
    expect(profile.name).toBe("JsonLee");
    expect(profile.avatarPreset).toBe("av1");
    expect(profile.phone).toBe("");
    expect(profile.email).toBe("");
    expect(appearance.cardCustomBg).toBe("");
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.icon)).toEqual(["github", "x", "discord"]);
    expect(items[0]?.url).toBe("https://github.com/JsonLee12138");
    expect(items[1]?.url).toBe("https://x.com/json_lee12138");
    expect(items[2]?.action).toBe("link");
    expect(items[2]?.url).toBe("https://discord.com/invite/666U6JTCQY");
    expect(items[2]?.label).toBe("Discord");

    expect(sanitizePhone("+86 138-0013-8000")).toBe("+8613800138000");
    expect(sanitizeEmail("hello@jsonlee12138.com")).toBe("hello@jsonlee12138.com");
    expect(sanitizeEmail("not-an-email")).toBe("");
    expect(formatPrivacySafeChipLabel("GitHub", "Open link")).toBe("GitHub · Open link");
  });
});

describe("Deterministic High-DPI QR renderer & drawRoundedRect compatibility", () => {
  it("generates deterministic matrices and draws via arcTo without relying on ctx.roundRect", () => {
    const m1 = computeQrMatrix("custom:https://jsonlee12138.com");
    const m2 = computeQrMatrix("custom:https://jsonlee12138.com");
    const m3 = computeQrMatrix("wechat:other_user");

    expect(m1).toHaveLength(25);
    expect(m1).toEqual(m2);
    expect(m1).not.toEqual(m3);
    // Center 5x5 badge cutout stays clear
    expect(m1[12]?.[12]).toBe(false);
    // Top-left finder corner is dark
    expect(m1[0]?.[0]).toBe(true);

    const { ctx, ops } = createSpyCanvasContext();
    drawRoundedRect(ctx, 10, 10, 34, 34, 9);
    expect(ops.filter((op) => op.startsWith("arcTo("))).toHaveLength(4);

    const spy2 = createSpyCanvasContext();
    const fakeCanvas: QrCanvasTarget = {
      width: 196,
      height: 196,
      getContext: (id) => (id === "2d" ? spy2.ctx : null),
    };
    const rendered = drawDeterministicQr(fakeCanvas, {
      icon: "custom",
      label: "JsonOS",
      handle: "https://jsonlee12138.com",
      devicePixelRatio: 3, // capped at 2
    });
    expect(rendered).toBe(true);
    expect(fakeCanvas.width).toBe(392);
    expect(fakeCanvas.height).toBe(392);
    expect(spy2.ops).toContain("scale(2,2)");
    expect(spy2.ops.filter((op) => op.startsWith("arcTo("))).toHaveLength(8);
    expect(spy2.ops.some((op) => op.startsWith("fillText(Js,"))).toBe(true);
  });
});

describe("BusinessCard SSR, privacy iron rule, drag freeze, Portal QR modal & focus restoration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders SSR cleanly in both en and zh with zero raw card.* keys and enforces privacy rules", () => {
    const enMessages = pickNamespaceMessages("en", "card");
    const zhMessages = pickNamespaceMessages("zh", "card");

    const enHtml = renderToStaticMarkup(
      createElement(BusinessCard, { messages: enMessages, documentTheme: "dark" }),
    );
    const zhHtml = renderToStaticMarkup(
      createElement(BusinessCard, { messages: zhMessages, documentTheme: "light" }),
    );

    // Zero raw card.* key leakage in SSR output
    expect(enHtml).not.toMatch(/\bcard\.(owner|actions|controls|qr)\./);
    expect(zhHtml).not.toMatch(/\bcard\.(owner|actions|controls|qr)\./);
    expect(enHtml).toContain("aspect-[5/3]");
    expect(enHtml).toContain("min-h-[214px]");
    expect(enHtml).toContain("JsonLee");
    expect(enHtml).toContain(enCard.owner.subtitle);
    expect(zhHtml).toContain(zhCard.owner.subtitle);

    // Empty phone & email must NOT render tel:/mailto: buttons
    expect(enHtml).not.toContain("tel:");
    expect(enHtml).not.toContain("mailto:");

    // Privacy check: phone, email, and secret handles must NEVER appear in tooltips or aria-label
    const sensitiveHtml = renderToStaticMarkup(
      createElement(BusinessCard, {
        messages: enMessages,
        profile: {
          phone: "+86 13800138999",
          email: "private-inbox@example.com",
        },
        items: [
          {
            id: "wx-secret",
            icon: "wechat",
            label: "WeChat",
            action: "copy",
            handle: "ultra_private_wx_id_777",
          },
          {
            id: "bad-link",
            icon: "github",
            label: "GitHub",
            action: "link",
            url: "javascript:alert(1)",
          },
        ],
      }),
    );

    expect(sensitiveHtml).toContain('aria-label="WeChat · Copy handle"');
    expect(sensitiveHtml).toContain('title="WeChat · Copy handle"');
    expect(sensitiveHtml).toContain('aria-label="Call phone"');
    expect(sensitiveHtml).toContain('aria-label="Send email"');
    expect(sensitiveHtml).not.toContain("ultra_private_wx_id_777");
    expect(sensitiveHtml).not.toContain('title="+86');
    expect(sensitiveHtml).not.toContain('aria-label="private-inbox@example.com"');
    expect(sensitiveHtml).toContain('href="#"');
    expect(sensitiveHtml).not.toContain("javascript:");
  });

  it("freezes 3D tilt (transform: none) and hides .card-sheen when isDragging=true", () => {
    const env = createMiniDomEnv();
    const enMessages = pickNamespaceMessages("en", "card");
    const reactRoot = createRoot(env.container as unknown as Element);

    act(() => {
      reactRoot.render(
        createElement(BusinessCard, {
          messages: enMessages,
          isDragging: true,
        }),
      );
    });

    const card = env.container.findFirst((el) => el.getAttribute("data-business-card") === "true");
    const sheen = env.container.findFirst((el) => el.getAttribute("data-card-sheen") === "true");
    expect(card).not.toBeNull();
    expect(sheen).not.toBeNull();
    expect(card?.getAttribute("data-dragging")).toBe("true");
    expect(card?.style.transform).toBe("none");
    expect(sheen?.getAttribute("data-sheen-hidden")).toBe("true");
    expect(sheen?.className).toContain("hidden");
    expect(sheen?.style.display).toBe("none");

    // Switching isDragging=false re-enables sheen and allows pointermove 3D tilt
    act(() => {
      reactRoot.render(
        createElement(BusinessCard, {
          messages: enMessages,
          isDragging: false,
        }),
      );
    });
    expect(card?.getAttribute("data-dragging")).toBe("false");
    expect(sheen?.getAttribute("data-sheen-hidden")).toBe("false");
    expect(sheen?.className).not.toContain("hidden");

    act(() => {
      card?.dispatchEvent({
        type: "pointermove",
        target: card,
        currentTarget: card,
        bubbles: true,
        cancelable: true,
        defaultPrevented: false,
        clientX: 460,
        clientY: 160,
        propagationStopped: false,
        preventDefault() {},
        stopPropagation() {},
      });
    });
    expect(String(card?.style.transform ?? "")).toContain("rotateX(");
    expect(String(card?.style.transform ?? "")).toContain("rotateY(");

    // Re-enabling isDragging immediately resets transform back to none and hides sheen
    act(() => {
      reactRoot.render(
        createElement(BusinessCard, {
          messages: enMessages,
          isDragging: true,
        }),
      );
    });
    expect(card?.style.transform).toBe("none");
    expect(sheen?.getAttribute("data-sheen-hidden")).toBe("true");

    act(() => {
      reactRoot.unmount();
    });
  });

  it("mounts QR modal & Toast via createPortal into document.body, handles Escape, and restores trigger focus", async () => {
    const env = createMiniDomEnv();
    const enMessages = pickNamespaceMessages("en", "card");
    const reactRoot = createRoot(env.container as unknown as Element);

    act(() => {
      reactRoot.render(
        createElement(BusinessCard, {
          messages: enMessages,
          items: [
            ...DEFAULT_OWNER_BUSINESS_CARD.items,
            {
              id: "owner-site-qr",
              icon: "custom",
              label: "JsonLee12138",
              action: "qr",
              handle: "https://jsonlee12138.com",
              url: "https://jsonlee12138.com",
            },
            {
              id: "qr-no-handle",
              icon: "wechat",
              label: "NoHandleQR",
              action: "qr",
              handle: "",
            },
          ],
        }),
      );
    });

    // Modal is closed initially
    expect(
      env.doc.body.findFirst((el) => el.getAttribute("data-card-qr-modal") === "true"),
    ).toBeNull();

    // Click QR chip
    const qrTrigger = env.container.findFirst(
      (el) => el.getAttribute("data-item-id") === "owner-site-qr",
    );
    expect(qrTrigger).not.toBeNull();
    qrTrigger!.focus();

    act(() => {
      qrTrigger!.click();
    });

    // Portal MUST render inside document.body, NOT inside card container
    const modalInContainer = env.container.findFirst(
      (el) => el.getAttribute("data-card-qr-modal") === "true",
    );
    const modalInBody = env.doc.body.findFirst(
      (el) => el.getAttribute("data-card-qr-modal") === "true",
    );
    expect(modalInContainer).toBeNull();
    expect(modalInBody).not.toBeNull();
    expect(modalInBody?.getAttribute("role")).toBe("dialog");
    expect(modalInBody?.getAttribute("aria-modal")).toBe("true");
    expect(modalInBody?.getAttribute("aria-labelledby")).toBe("qrModalTitle");
    expect(modalInBody?.className).toContain("z-[50]");

    // Deterministic QR canvas rendered cleanly via drawRoundedRect
    expect(env.canvasContexts.length).toBeGreaterThanOrEqual(1);

    // Close button automatically focused on open
    const closeBtn = modalInBody?.findFirst(
      (el) => el.getAttribute("data-card-qr-close") === "true",
    );
    expect(env.doc.activeElement).toBe(closeBtn);

    // Copy handle button present because handle is set; clicking copies and portals Toast at z-[60]
    const copyBtn = modalInBody?.findFirst((el) => el.getAttribute("data-card-qr-copy") === "true");
    expect(copyBtn).not.toBeNull();

    await act(async () => {
      copyBtn!.click();
      await Promise.resolve();
    });

    expect(env.clipboardWrite).toHaveBeenCalledWith("https://jsonlee12138.com");
    const toastInBody = env.doc.body.findFirst(
      (el) => el.getAttribute("data-card-toast") === "true",
    );
    expect(toastInBody).not.toBeNull();
    expect(toastInBody?.className).toContain("z-[60]");
    expect(toastInBody?.textContent).toContain("Copied JsonLee12138");
    expect(toastInBody?.textContent).not.toContain("https://");

    // Pressing Escape closes modal AND restores focus to original trigger button
    act(() => {
      env.doc.dispatchKeyDown("Escape");
    });
    expect(
      env.doc.body.findFirst((el) => el.getAttribute("data-card-qr-modal") === "true"),
    ).toBeNull();
    expect(env.doc.activeElement).toBe(qrTrigger);

    // Opening QR item with empty handle hides copy button
    const noHandleTrigger = env.container.findFirst(
      (el) => el.getAttribute("data-item-id") === "qr-no-handle",
    );
    expect(noHandleTrigger).not.toBeNull();
    act(() => {
      noHandleTrigger!.click();
    });
    const secondModal = env.doc.body.findFirst(
      (el) => el.getAttribute("data-card-qr-modal") === "true",
    );
    expect(secondModal).not.toBeNull();
    expect(
      secondModal?.findFirst((el) => el.getAttribute("data-card-qr-copy") === "true"),
    ).toBeNull();

    // Clicking backdrop closes modal and restores focus to noHandleTrigger
    act(() => {
      secondModal!.click();
    });
    expect(
      env.doc.body.findFirst((el) => el.getAttribute("data-card-qr-modal") === "true"),
    ).toBeNull();
    expect(env.doc.activeElement).toBe(noHandleTrigger);

    act(() => {
      reactRoot.unmount();
    });
  });

  it("renders rich 22-item and 35-item tiers without breaking layout structure", () => {
    const enMessages = pickNamespaceMessages("en", "card");
    const html22 = renderToStaticMarkup(
      createElement(BusinessCard, {
        messages: enMessages,
        items: makeItems(22),
      }),
    );
    expect(html22).toContain('data-density-tier="rich"');
    expect(html22).toContain('data-density-subtier="three-rows-compressed"');
    expect(html22).not.toContain("max-h-[118px]");

    const html35 = renderToStaticMarkup(
      createElement(BusinessCard, {
        messages: enMessages,
        items: makeItems(35),
      }),
    );
    expect(html35).toContain('data-density-subtier="overflow-scroll"');
    expect(html35).toContain("max-h-[118px] overflow-y-auto no-scrollbar");
  });

  it("complies with repository zero-legacy-mirror static gate and includes frosted CSS contracts", () => {
    const checkedFiles = [
      "src/data/business-card.ts",
      "src/styles/business-card.css",
      "src/components/card/BusinessCard.tsx",
      "src/components/card/BusinessCardQrModal.tsx",
      "src/components/card/CardIcons.tsx",
      "src/components/card/card-layout.ts",
      "src/components/card/qr-canvas.ts",
    ];
    const forbiddenMirror = /\bmirror-(surface|elevated|nav|pill|highlight)\b/;
    for (const rel of checkedFiles) {
      const content = readFileSync(resolve(root, rel), "utf8");
      expect(content, rel).not.toMatch(forbiddenMirror);
      expect(content, rel).not.toContain("--mirror-highlight");
      expect(content, rel).not.toContain("--surface-sheen");
      expect(content, rel).not.toContain("via-white/30");
    }

    const css = readFileSync(resolve(root, "src/styles/business-card.css"), "utf8");
    expect(css).toContain("perspective: 1100px");
    expect(css).toContain(".biz-card-shell");
    expect(css).toContain(".card-sheen");
    expect(css).toContain(".guard-dark-text");
    expect(css).toContain(".guard-light-text");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(DEFAULT_CARD_APPEARANCE.cardBlur).toBe(20);
  });

  it("configures UnoCSS content.pipeline.include to scan src/components/**/*.ts so card-layout.ts utilities are extracted", () => {
    const pipeline = unoConfig.content?.pipeline;
    expect(pipeline).toBeDefined();
    expect(pipeline).not.toBe(false);

    const includePatterns =
      pipeline && typeof pipeline === "object" && "include" in pipeline
        ? Array.isArray(pipeline.include)
          ? pipeline.include
          : pipeline.include
            ? [pipeline.include]
            : []
        : [];
    expect(includePatterns.length).toBeGreaterThanOrEqual(2);

    const matchesPath = (targetPath: string) =>
      includePatterns.some((pattern) =>
        pattern instanceof RegExp
          ? pattern.test(targetPath)
          : typeof pattern === "string"
            ? targetPath.includes(pattern)
            : false,
      );

    expect(matchesPath("src/components/card/card-layout.ts")).toBe(true);
    expect(matchesPath("/abs/path/src/components/card/card-layout.ts?astro")).toBe(true);
    expect(matchesPath("src/components/desktop/MacDesktopWorkspace.tsx")).toBe(true);
    expect(matchesPath("src/layouts/BaseLayout.astro")).toBe(true);

    const unoSource = readFileSync(resolve(root, "uno.config.ts"), "utf8");
    expect(unoSource).toContain("content:");
    expect(unoSource).toContain("pipeline:");
    expect(unoSource).toContain("include:");
    expect(unoSource).toContain("src\\/components\\/.*\\.ts");
  });

  it("renders flush={true} as matte translucent frosted glass without perspective/preserve-3d or liquid sheen", () => {
    const enMessages = pickNamespaceMessages("en", "card");
    const flushHtml = renderToStaticMarkup(
      createElement(BusinessCard, {
        messages: enMessages,
        documentTheme: "light",
        showControls: false,
        flush: true,
      }),
    );
    expect(flushHtml).toContain('data-card-flush="true"');
    expect(flushHtml).not.toContain("card-stage-perspective");
    expect(flushHtml).not.toContain('data-card-sheen="true"');
    expect(flushHtml).toContain("backdrop-filter:blur(20px) saturate(120%)");
    expect(flushHtml).toContain("rgba(255, 255, 255, 0.56)");

    const css = readFileSync(resolve(root, "src/styles/business-card.css"), "utf8");
    expect(css).toContain('.biz-card-shell:not([data-card-flush="true"])');
  });
});
