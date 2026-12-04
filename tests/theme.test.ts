import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  getThemeColor,
  resolveStoredTheme,
  toggleTheme,
} from "../src/lib/theme";

const root = resolve(import.meta.dirname, "..");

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

  it("enforces zero-FOUC head script, ClientRouter, and astro:before-swap persistence in BaseLayout", () => {
    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");

    expect(baseLayout).toContain("ClientRouter");
    expect(baseLayout).toContain('localStorage.getItem("blog:theme")');
    expect(baseLayout).toContain("document.documentElement.dataset.theme");
    expect(baseLayout).toContain("astro:before-swap");
    expect(baseLayout).toContain("newDocument.documentElement.dataset.theme");
    expect(baseLayout).toContain("bootPending");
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

  it("enforces ARCHITECTURE Section 3.1 tokens and typography stacks", () => {
    const tokensCss = readFileSync(resolve(root, "src/styles/tokens.css"), "utf8");
    const requiredTokens = [
      "--bg-canvas: #000000",
      "--bg-surface: #050507",
      "--bg-elevated: #0a0a0e",
      "--border-rim-top: rgba(255, 255, 255, 0.22)",
      "--border-hairline: rgba(255, 255, 255, 0.1)",
      "--text-primary: #f7f7f8",
      "--text-secondary: #a6a8b1",
      "--text-muted: #767a87",
      "--accent-phosphor: #58f2b6",
      "--bg-canvas: #fafafa",
      "--bg-surface: #ffffff",
      "--bg-elevated: #f4f4f6",
      "--text-primary: #09090b",
      "--text-secondary: #484b54",
      "--text-muted: #636773",
      "Instrument Serif",
      "Newsreader",
      "Songti SC",
      "Noto Serif SC",
      "Inter",
      "PingFang SC",
      "Maple Mono",
      "Maple Mono NF CN",
    ];
    for (const token of requiredTokens) {
      expect(tokensCss.toLowerCase()).toContain(token.toLowerCase());
    }
  });
});
