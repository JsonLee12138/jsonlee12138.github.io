import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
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

function extractCssVarHex(block: string, varName: string): string {
  const match = block.match(new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) {
    throw new Error(`Missing hex token ${varName}`);
  }
  return match[1];
}

describe("theme system contracts", () => {
  it("defaults to Glossy Mirror Black dark theme when storage is empty or invalid", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(THEME_STORAGE_KEY).toBe("blog:theme");
    expect(resolveStoredTheme(null)).toBe("dark");
    expect(resolveStoredTheme(undefined)).toBe("dark");
    expect(resolveStoredTheme("")).toBe("dark");
    expect(resolveStoredTheme("sepia")).toBe("dark");
    expect(resolveStoredTheme("light")).toBe("light");
    expect(resolveStoredTheme("dark")).toBe("dark");
  });

  it("toggles between dark and light themes and returns exact theme-color values", () => {
    expect(toggleTheme("dark")).toBe("light");
    expect(toggleTheme("light")).toBe("dark");
    expect(THEME_COLORS.dark).toBe("#000000");
    expect(THEME_COLORS.light).toBe("#fafafa");
    expect(getThemeColor("dark")).toBe("#000000");
    expect(getThemeColor("light")).toBe("#fafafa");
  });

  it("reads and applies theme state onto documentElement and meta[name=theme-color]", () => {
    const setAttributeCalls: Array<[string, string]> = [];
    const mockMeta = {
      setAttribute(name: string, value: string) {
        setAttributeCalls.push([name, value]);
      },
    };
    const mockDocWithMeta = {
      documentElement: { dataset: {} as Record<string, string | undefined> },
      querySelector(selector: string) {
        return selector === 'meta[name="theme-color"]' ? mockMeta : null;
      },
    } as unknown as Document;

    expect(readDocumentTheme(mockDocWithMeta)).toBe("dark");

    applyThemeToDocument(mockDocWithMeta, "light");
    expect(mockDocWithMeta.documentElement.dataset.theme).toBe("light");
    expect(readDocumentTheme(mockDocWithMeta)).toBe("light");
    expect(setAttributeCalls).toEqual([["content", "#fafafa"]]);

    const mockDocWithoutMeta = {
      documentElement: { dataset: { theme: "light" } as Record<string, string | undefined> },
      querySelector: () => null,
    } as unknown as Document;

    applyThemeToDocument(mockDocWithoutMeta, "dark");
    expect(mockDocWithoutMeta.documentElement.dataset.theme).toBe("dark");
    expect(readDocumentTheme(mockDocWithoutMeta)).toBe("dark");
  });

  it("enforces zero-FOUC head script, local @fontsource fonts, ClientRouter, and astro:before-swap persistence", () => {
    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");

    expect(baseLayout).toContain("ClientRouter");
    expect(baseLayout).toContain("@fontsource/instrument-serif");
    expect(baseLayout).toContain("@fontsource/inter");
    expect(baseLayout).toContain("@fontsource/maple-mono");
    expect(baseLayout).not.toContain("cdn.jsdelivr.net");
    expect(baseLayout).toContain('localStorage.getItem("blog:theme")');
    expect(baseLayout).toContain("document.documentElement.dataset.theme");
    expect(baseLayout).toContain("astro:before-swap");
    expect(baseLayout).toContain("newDocument.documentElement.dataset.theme");
    expect(baseLayout).toContain("bootPending");
    expect(baseLayout).toContain('raw === "light" || raw === "dark"');
    expect(baseLayout).toContain('event.key === "Escape"');
    expect(baseLayout).toContain('data-slot="replay-boot"');
    expect(baseLayout).toContain('rel="canonical"');
    expect(baseLayout).toContain('hreflang="x-default"');
    expect(baseLayout).not.toContain("window.location.replace");
    expect(baseLayout).not.toContain('http-equiv="refresh"');
  });

  it("enforces ReadingLayout quiet mode, 68ch width, 1.8 line-height, and toc/comments slots", () => {
    const readingLayout = readFileSync(resolve(root, "src/layouts/ReadingLayout.astro"), "utf8");
    const mirrorCss = readFileSync(resolve(root, "src/styles/mirror.css"), "utf8");

    expect(readingLayout).toContain("quietMode={true}");
    expect(readingLayout).toContain("max-w-[68ch]");
    expect(readingLayout).toContain('name="toc"');
    expect(readingLayout).toContain('name="comments"');
    expect(readingLayout).toContain('data-slot="comments"');
    expect(mirrorCss).toContain("max-width: 68ch");
    expect(mirrorCss).toContain("line-height: 1.8");
    expect(mirrorCss).toContain("data-reading-quiet");
  });

  it("enforces ARCHITECTURE Section 3.1 tokens, typography stacks, and WCAG AA contrast on both themes", () => {
    const tokensCss = readFileSync(resolve(root, "src/styles/tokens.css"), "utf8");
    const [darkBlock, lightBlock] = tokensCss.split('[data-theme="light"]');
    expect(darkBlock).toBeDefined();
    expect(lightBlock).toBeDefined();

    for (const fontName of [
      "Instrument Serif",
      "Newsreader",
      "Songti SC",
      "Noto Serif SC",
      "Inter",
      "PingFang SC",
      "Maple Mono",
      "Maple Mono NF CN",
    ]) {
      expect(tokensCss).toContain(fontName);
    }

    const darkBgVars = ["--bg-canvas", "--bg-surface", "--bg-elevated"].map((v) =>
      extractCssVarHex(darkBlock, v),
    );
    const darkFgVars = [
      "--text-primary",
      "--text-secondary",
      "--text-muted",
      "--accent-phosphor",
    ].map((v) => extractCssVarHex(darkBlock, v));

    for (const bg of darkBgVars) {
      for (const fg of darkFgVars) {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }

    const lightBgVars = ["--bg-canvas", "--bg-surface", "--bg-elevated"].map((v) =>
      extractCssVarHex(lightBlock, v),
    );
    const lightFgVars = [
      "--text-primary",
      "--text-secondary",
      "--text-muted",
      "--accent-phosphor",
    ].map((v) => extractCssVarHex(lightBlock, v));

    for (const bg of lightBgVars) {
      for (const fg of lightFgVars) {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
