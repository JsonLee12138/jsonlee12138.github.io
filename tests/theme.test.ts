import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentForm } from "../src/components/comments/CommentForm";
import { pickNamespaceMessages } from "../src/i18n";
import {
  DEFAULT_THEME,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getThemeColor,
  readDocumentTheme,
  resolveStoredTheme,
  toggleTheme,
} from "../src/lib/theme";

const root = resolve(import.meta.dirname, "..");

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const linearize = (channel: number) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = hexToRelativeLuminance(fgHex);
  const l2 = hexToRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  if (!match) {
    throw new Error(`Missing CSS block for selector: ${selector}`);
  }
  return match[1];
}

function extractCssVarHex(block: string, varName: string): string {
  const match = block.match(new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) {
    throw new Error(`Missing hex token ${varName}`);
  }
  return match[1];
}

describe("theme system contracts", () => {
  it("defaults to warm editorial light theme when storage is empty or invalid", () => {
    expect(DEFAULT_THEME).toBe("light");
    expect(THEME_STORAGE_KEY).toBe("blog:theme");
    expect(resolveStoredTheme(null)).toBe("light");
    expect(resolveStoredTheme(undefined)).toBe("light");
    expect(resolveStoredTheme("")).toBe("light");
    expect(resolveStoredTheme("sepia")).toBe("light");
    expect(resolveStoredTheme("light")).toBe("light");
    expect(resolveStoredTheme("dark")).toBe("dark");
  });

  it("toggles between light and dark themes and returns exact warm editorial theme-color values", () => {
    expect(toggleTheme("light")).toBe("dark");
    expect(toggleTheme("dark")).toBe("light");
    expect(THEME_COLORS.light).toBe("#F7F7EE");
    expect(THEME_COLORS.dark).toBe("#141411");
    expect(getThemeColor("light")).toBe("#F7F7EE");
    expect(getThemeColor("dark")).toBe("#141411");
  });

  it("reads and applies theme state onto documentElement and meta[name=theme-color] without redundant writes", () => {
    let themeWriteCount = 0;
    let storedTheme: string | undefined;
    const setAttributeCalls: Array<[string, string]> = [];
    let metaContent = "";

    const mockMeta = {
      getAttribute(name: string) {
        return name === "content" ? metaContent : null;
      },
      setAttribute(name: string, value: string) {
        setAttributeCalls.push([name, value]);
        if (name === "content") {
          metaContent = value;
        }
      },
    };
    const dataset = {} as Record<string, string | undefined>;
    Object.defineProperty(dataset, "theme", {
      enumerable: true,
      get() {
        return storedTheme;
      },
      set(next: string | undefined) {
        themeWriteCount += 1;
        storedTheme = next;
      },
    });
    const mockDocWithMeta = {
      documentElement: { dataset },
      querySelector(selector: string) {
        return selector === 'meta[name="theme-color"]' ? mockMeta : null;
      },
    } as unknown as Document;

    expect(readDocumentTheme(mockDocWithMeta)).toBe("light");

    applyThemeToDocument(mockDocWithMeta, "dark");
    expect(mockDocWithMeta.documentElement.dataset.theme).toBe("dark");
    expect(readDocumentTheme(mockDocWithMeta)).toBe("dark");
    expect(themeWriteCount).toBe(1);
    expect(setAttributeCalls).toEqual([["content", "#141411"]]);

    // Applying the same theme again must not trigger redundant DOM mutations
    applyThemeToDocument(mockDocWithMeta, "dark");
    expect(themeWriteCount).toBe(1);
    expect(setAttributeCalls).toEqual([["content", "#141411"]]);

    applyThemeToDocument(mockDocWithMeta, "light");
    expect(mockDocWithMeta.documentElement.dataset.theme).toBe("light");
    expect(themeWriteCount).toBe(2);
    expect(setAttributeCalls).toEqual([
      ["content", "#141411"],
      ["content", "#F7F7EE"],
    ]);

    const mockDocWithoutMeta = {
      documentElement: { dataset: { theme: "light" } as Record<string, string | undefined> },
      querySelector: () => null,
    } as unknown as Document;

    applyThemeToDocument(mockDocWithoutMeta, "dark");
    expect(mockDocWithoutMeta.documentElement.dataset.theme).toBe("dark");
    expect(readDocumentTheme(mockDocWithoutMeta)).toBe("dark");
  });

  it("enforces light-default BaseLayout head, local fonts, editorial-os.css, conditional CRT preload, and mutation guard", () => {
    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");

    expect(baseLayout).toContain("ClientRouter");
    expect(baseLayout).toContain('import "../styles/editorial-os.css"');
    expect(baseLayout).not.toContain("../styles/mirror.css");
    expect(baseLayout).toContain("@fontsource/instrument-serif");
    expect(baseLayout).toContain("@fontsource/inter/latin-700.css");
    expect(baseLayout).toContain("@fontsource/newsreader/latin-400-italic.css");
    expect(baseLayout).toContain("@fontsource/maple-mono");
    expect(baseLayout).not.toContain("cdn.jsdelivr.net");

    expect(baseLayout).toContain('<html lang={htmlLang} data-theme="light">');
    expect(baseLayout).toContain('<meta name="theme-color" content="#F7F7EE" />');
    expect(baseLayout).toContain('aria-label={t("common.theme.switchToDark")}');
    expect(baseLayout).toContain('<span data-theme-label>{t("common.theme.light")}</span>');

    expect(baseLayout).toContain('localStorage.getItem("blog:theme")');
    expect(baseLayout).toContain('saved === "dark" ? "dark" : "light"');
    expect(baseLayout).toContain("#141411");
    expect(baseLayout).toContain("#F7F7EE");
    expect(baseLayout).toContain("document.documentElement.dataset.theme");
    expect(baseLayout).toContain("astro:before-swap");
    expect(baseLayout).toContain("newDocument.documentElement.dataset.theme");
    expect(baseLayout).toContain("bootPending");
    expect(baseLayout).toContain('raw === "light" || raw === "dark"');
    expect(baseLayout).toContain("document.documentElement.dataset.theme !== raw");
    expect(baseLayout).toContain('event.key === "Escape"');
    expect(baseLayout).toContain('data-slot="replay-boot"');
    expect(baseLayout).toContain('rel="canonical"');
    expect(baseLayout).toContain('hreflang="x-default"');
    expect(baseLayout).not.toContain("window.location.replace");
    expect(baseLayout).not.toContain('http-equiv="refresh"');

    // CRT studio asset must only be preloaded inside the runtime if (!skip) branch
    expect(baseLayout).not.toMatch(/<link[^>]+crt-monitor-studio\.webp/i);
    const ifNotSkipMatch = baseLayout.match(/if \(!skip\) \{([\s\S]*?)2600\);/);
    expect(ifNotSkipMatch).not.toBeNull();
    expect(ifNotSkipMatch?.[1]).toContain("/images/boot/crt-monitor-studio.webp");
    expect(ifNotSkipMatch?.[1]).toContain('preload.rel = "preload"');
    expect(ifNotSkipMatch?.[1]).toContain('preload.as = "image"');
    expect(ifNotSkipMatch?.[1]).toContain('preload.setAttribute("fetchpriority", "high")');
  });

  it("removes mirror.css and enforces flat Editorial OS surfaces, ReadingLayout quiet mode, and zero ::before glare", () => {
    expect(existsSync(resolve(root, "src/styles/mirror.css"))).toBe(false);

    const readingLayout = readFileSync(resolve(root, "src/layouts/ReadingLayout.astro"), "utf8");
    const editorialCss = readFileSync(resolve(root, "src/styles/editorial-os.css"), "utf8");
    const unoConfig = readFileSync(resolve(root, "uno.config.ts"), "utf8");

    expect(readingLayout).toContain("quietMode={true}");
    expect(readingLayout).toContain("max-w-[68ch]");
    expect(readingLayout).toContain('name="toc"');
    expect(readingLayout).toContain('name="comments"');
    expect(readingLayout).toContain('data-slot="comments"');

    for (const selector of [
      ".font-display",
      ".font-grotesk",
      ".font-editorial",
      ".os-window",
      ".os-window-titlebar",
      ".os-panel",
      ".os-pill",
      ".os-menubar",
      ".editorial-theater",
      ".reading-prose",
      '[data-reading-quiet="true"]',
    ]) {
      expect(editorialCss).toContain(selector);
    }

    for (const legacySelector of [
      ".mirror-surface",
      ".mirror-elevated",
      ".mirror-nav",
      ".mirror-pill",
    ]) {
      expect(editorialCss).not.toContain(legacySelector);
    }

    expect(editorialCss).toContain("max-width: 68ch");
    expect(editorialCss).toContain("line-height: 1.8");
    expect(editorialCss).not.toContain("::before");
    expect(editorialCss).not.toContain("--mirror-highlight");
    expect(editorialCss).not.toContain("--surface-sheen");

    expect(unoConfig).toContain("grotesk:");
    expect(unoConfig).toContain("editorial:");
    expect(unoConfig).toContain('stone: "var(--bg-stone)"');
    expect(unoConfig).toContain('strong: "var(--border-strong)"');
    expect(unoConfig).toContain('editorial: "var(--accent-editorial)"');
  });

  it("ships CRT studio WebP asset within <= 140KB budget and exact 1376x768 resolution", () => {
    const assetPath = resolve(root, "public/images/boot/crt-monitor-studio.webp");
    expect(existsSync(assetPath)).toBe(true);

    const sizeBytes = statSync(assetPath).size;
    expect(sizeBytes).toBeGreaterThan(1024);
    expect(sizeBytes).toBeLessThanOrEqual(140 * 1024);

    const header = readFileSync(assetPath);
    expect(header.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(header.subarray(8, 12).toString("ascii")).toBe("WEBP");
    const chunk = header.subarray(12, 16).toString("ascii");
    let width = 0;
    let height = 0;
    if (chunk === "VP8 ") {
      width = header.readUInt16LE(26) & 0x3fff;
      height = header.readUInt16LE(28) & 0x3fff;
    } else if (chunk === "VP8X") {
      width = 1 + (header[24] | (header[25] << 8) | (header[26] << 16));
      height = 1 + (header[27] | (header[28] << 8) | (header[29] << 16));
    }
    expect(width).toBe(1376);
    expect(height).toBe(768);
  });

  it("enforces warm editorial tokens, typography stacks, zero plastic sheen vars, and WCAG AA >= 4.5:1 across Light, Dark, and .editorial-theater", () => {
    const tokensCss = readFileSync(resolve(root, "src/styles/tokens.css"), "utf8");

    expect(tokensCss).not.toContain("--mirror-highlight");
    expect(tokensCss).not.toContain("--surface-sheen");
    expect(tokensCss).not.toContain("--mirror-shadow");

    for (const fontToken of [
      "--font-grotesk",
      "--font-display",
      "--font-editorial",
      "--font-sans",
      "--font-mono",
      "Instrument Serif",
      "Newsreader",
      "Songti SC",
      "Noto Serif SC",
      "Inter",
      "PingFang SC",
      "Maple Mono",
      "Maple Mono NF CN",
    ]) {
      expect(tokensCss).toContain(fontToken);
    }

    const lightBlock = extractCssBlock(tokensCss, ':root,\n[data-theme="light"]');
    const darkBlock = extractCssBlock(tokensCss, '[data-theme="dark"]');
    const theaterBlock = extractCssBlock(tokensCss, ".editorial-theater");

    expect(lightBlock).toContain("color-scheme: light");
    expect(darkBlock).toContain("color-scheme: dark");
    expect(theaterBlock).toContain("color-scheme: dark");

    const bgTokenNames = ["--bg-canvas", "--bg-surface", "--bg-elevated", "--bg-stone"] as const;
    const fgTokenNames = [
      "--text-primary",
      "--text-secondary",
      "--text-muted",
      "--accent-phosphor",
      "--accent-editorial",
    ] as const;

    const scopes = [
      { name: "light", block: lightBlock },
      { name: "dark", block: darkBlock },
      { name: ".editorial-theater", block: theaterBlock },
    ] as const;

    for (const scope of scopes) {
      const bgs = bgTokenNames.map((v) => ({ name: v, hex: extractCssVarHex(scope.block, v) }));
      const fgs = fgTokenNames.map((v) => ({ name: v, hex: extractCssVarHex(scope.block, v) }));

      for (const bg of bgs) {
        for (const fg of fgs) {
          const ratio = contrastRatio(fg.hex, bg.hex);
          expect(
            ratio,
            `${scope.name} ${fg.name} (${fg.hex}) on ${bg.name} (${bg.hex}) must be >= 4.5:1`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("enforces zero legacy mirror-* / sheen tokens across all src/ files (excluding src/content/**)", () => {
    const srcRoot = resolve(root, "src");
    const contentRoot = resolve(root, "src/content");
    const scannedFiles: string[] = [];

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = resolve(dir, entry.name);
        if (entry.isDirectory()) {
          if (fullPath === contentRoot) {
            continue;
          }
          walk(fullPath);
        } else if (entry.isFile()) {
          scannedFiles.push(fullPath);
        }
      }
    };

    walk(srcRoot);
    expect(scannedFiles.length).toBeGreaterThan(20);

    const forbiddenMirrorClass = /\bmirror-(surface|elevated|nav|pill|highlight)\b/;
    for (const filePath of scannedFiles) {
      const rel = relative(root, filePath);
      const source = readFileSync(filePath, "utf8");
      expect(source, `${rel} must not contain legacy mirror-* classes`).not.toMatch(
        forbiddenMirrorClass,
      );
      expect(source, `${rel} must not contain --mirror-highlight`).not.toContain(
        "--mirror-highlight",
      );
      expect(source, `${rel} must not contain --surface-sheen`).not.toContain("--surface-sheen");
      expect(source, `${rel} must not contain via-white/30`).not.toContain("via-white/30");
    }
  });
});

describe("CommentForm Turnstile dual-ref MutationObserver guard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("re-renders Turnstile on theme change only while unverified and preserves solved tokens", () => {
    class MiniNode {
      nodeType: number;
      parentNode: MiniNode | null = null;
      childNodes: MiniNode[] = [];
      ownerDocument: MiniDocument;
      constructor(nodeType: number, ownerDocument: MiniDocument) {
        this.nodeType = nodeType;
        this.ownerDocument = ownerDocument;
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
      namespaceURI = "http://www.w3.org/1999/xhtml";
      attributes = new Map<string, string>();
      dataset: Record<string, string> = {};
      className = "";
      value = "";
      constructor(tagName: string, ownerDocument: MiniDocument) {
        super(1, ownerDocument);
        this.tagName = tagName.toUpperCase();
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
      addEventListener(): void {}
      removeEventListener(): void {}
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
        this.documentElement.dataset.theme = "light";
        this.body = new MiniElement("body", this);
        this.head = new MiniElement("head", this);
      }
      createElement(tag: string): MiniElement {
        return new MiniElement(tag, this);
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
      addEventListener(): void {}
      removeEventListener(): void {}
    }

    const doc = new MiniDocument();
    const container = doc.createElement("div");

    interface CapturedTurnstileOptions {
      sitekey: string;
      theme?: "dark" | "light" | "auto";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    }

    const renderCalls: CapturedTurnstileOptions[] = [];
    const removedIds: string[] = [];
    let widgetSeq = 0;

    const turnstileMock = {
      render: (_el: HTMLElement, options: CapturedTurnstileOptions) => {
        widgetSeq += 1;
        renderCalls.push(options);
        return `widget-${widgetSeq}`;
      },
      reset: vi.fn(),
      remove: (id: string) => {
        removedIds.push(id);
      },
    };

    const observerCallbacks: Array<() => void> = [];
    let disconnectCount = 0;
    class FakeMutationObserver {
      private cb: () => void;
      constructor(cb: () => void) {
        this.cb = cb;
      }
      observe() {
        observerCallbacks.push(this.cb);
      }
      disconnect() {
        disconnectCount += 1;
      }
    }

    const win = {
      document: doc,
      turnstile: turnstileMock,
      HTMLIFrameElement: class HTMLIFrameElement {},
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    doc.defaultView = win;

    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("MutationObserver", FakeMutationObserver);
    vi.stubGlobal("Node", MiniNode);
    vi.stubGlobal("Element", MiniElement);
    vi.stubGlobal("HTMLElement", MiniElement);

    const messages = pickNamespaceMessages("en", "comments");
    const reactRoot = createRoot(container as unknown as Element);

    act(() => {
      reactRoot.render(
        createElement(CommentForm, {
          slug: "essays/quiet-everyday-ai",
          locale: "en",
          messages,
          authUser: null,
          replyTo: null,
          onClearReply: () => {},
          turnstileSiteKey: "site-key-test",
        }),
      );
    });

    // 1. Initial mount renders light theme widget
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.theme).toBe("light");
    expect(observerCallbacks).toHaveLength(1);

    // 2. Switching theme to dark BEFORE solving Turnstile re-renders widget in dark theme
    doc.documentElement.dataset.theme = "dark";
    act(() => {
      observerCallbacks[0]?.();
    });
    expect(removedIds).toEqual(["widget-1"]);
    expect(renderCalls).toHaveLength(2);
    expect(renderCalls[1]?.theme).toBe("dark");

    // 3. After user passes Turnstile verification, toggling theme MUST NOT tear down widget
    act(() => {
      renderCalls[1]?.callback?.("verified-turnstile-token");
    });
    doc.documentElement.dataset.theme = "light";
    act(() => {
      observerCallbacks[0]?.();
    });
    expect(removedIds).toEqual(["widget-1"]);
    expect(renderCalls).toHaveLength(2);

    // 4. Once token expires, a subsequent theme observation re-renders to match current light theme
    act(() => {
      renderCalls[1]?.["expired-callback"]?.();
    });
    act(() => {
      observerCallbacks[0]?.();
    });
    expect(removedIds).toEqual(["widget-1", "widget-2"]);
    expect(renderCalls).toHaveLength(3);
    expect(renderCalls[2]?.theme).toBe("light");

    act(() => {
      reactRoot.unmount();
    });
    expect(disconnectCount).toBe(1);
    expect(removedIds).toEqual(["widget-1", "widget-2", "widget-3"]);
  });
});
