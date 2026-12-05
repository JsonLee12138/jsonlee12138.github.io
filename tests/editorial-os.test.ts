import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhaseStatusBadge } from "../src/components/PhaseStatusBadge";
import {
  CURSOR_PANEL_TOGGLE_EVENT,
  INITIAL_OS_CLOCK,
  OsStatusCluster,
  formatOsClock,
} from "../src/components/os/OsStatusCluster";
import {
  RomanChapterNav,
  selectActiveChapterId,
  type EditorialChapter,
} from "../src/components/os/RomanChapterNav";
import { pickNamespaceMessages } from "../src/i18n";

const root = resolve(import.meta.dirname, "..");

const R3_TOUCHED_SOURCES = [
  "src/layouts/BaseLayout.astro",
  "src/components/os/OsMenuBar.astro",
  "src/components/os/OsStatusCluster.tsx",
  "src/components/os/EditorialGridBackdrop.astro",
  "src/components/os/RomanChapterNav.tsx",
  "src/components/HomeLanding.astro",
  "src/components/PhaseStatusBadge.tsx",
  "src/components/visual/ProductVisualStage.tsx",
  "src/pages/index.astro",
  "src/pages/zh/index.astro",
  "src/pages/products/index.astro",
  "src/pages/products/[slug].astro",
  "src/pages/zh/products/index.astro",
  "src/pages/zh/products/[slug].astro",
] as const;

describe("Editorial OS shell, Roman chapter nav, and atelier asset contracts (P4-R3)", () => {
  it("enforces OsStatusCluster singleton subscription, external cursor trigger, and '--:--' SSR clock", () => {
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
    const ssrHtml = renderToStaticMarkup(createElement(OsStatusCluster, { messages }));
    expect(ssrHtml).toContain('data-cursor-panel-external-trigger="true"');
    expect(ssrHtml).toContain(">--:--</time>");
    expect(ssrHtml).toContain("Everyday AI Ready");

    expect(menuBarSource).toContain("os-menubar");
    expect(menuBarSource).toContain('data-slot="replay-boot"');
    expect(menuBarSource).toContain('<slot name="replay-boot" />');
    expect(menuBarSource).toContain('t("common.os.systemName")');
    expect(menuBarSource).toContain('t("common.os.menuBarLabel")');
    expect(menuBarSource).toContain('aria-pressed="false"');
    expect(menuBarSource).toContain("data-theme-toggle");
  });

  it("renders RomanChapterNav I-IV inside an opaque .os-panel with dotted leaders and IntersectionObserver", () => {
    const source = readFileSync(resolve(root, "src/components/os/RomanChapterNav.tsx"), "utf8");
    expect(source).toContain("IntersectionObserver");
    expect(source).toContain("os-panel");
    expect(source).toContain("border-dotted");

    const chapters: EditorialChapter[] = [
      { id: "manifesto", roman: "I", label: "Manifesto" },
      { id: "products", roman: "II", label: "Products" },
      { id: "writing", roman: "III", label: "Writing" },
      { id: "colophon", roman: "IV", label: "Colophon" },
    ];

    const html = renderToStaticMarkup(
      createElement(RomanChapterNav, {
        chapters,
        ariaLabel: "Chapter index",
        headingLabel: "Contents",
      }),
    );
    expect(html).toContain("os-panel");
    expect(html).toContain('aria-label="Chapter index"');
    expect(html).toContain('href="#manifesto"');
    expect(html).toContain('href="#products"');
    expect(html).toContain('href="#writing"');
    expect(html).toContain('href="#colophon"');
    expect(html).toContain(">I<");
    expect(html).toContain(">II<");
    expect(html).toContain(">III<");
    expect(html).toContain(">IV<");
    expect(html).toContain('data-chapter-leader="true"');

    // Empty chapter list renders nothing
    expect(
      renderToStaticMarkup(
        createElement(RomanChapterNav, { chapters: [], ariaLabel: "Chapter index" }),
      ),
    ).toBe("");

    // Active chapter selection picks highest intersecting ratio or earliest intersecting section
    expect(
      selectActiveChapterId(
        chapters,
        [
          { id: "manifesto", isIntersecting: true, intersectionRatio: 0.2, top: -200 },
          { id: "products", isIntersecting: true, intersectionRatio: 0.85, top: 80 },
        ],
        "manifesto",
      ),
    ).toBe("products");

    expect(
      selectActiveChapterId(
        chapters,
        [{ id: "manifesto", isIntersecting: false, intersectionRatio: 0, top: -500 }],
        "writing",
      ),
    ).toBe("writing");
  });

  it("enforces EditorialGridBackdrop quietMode suppression and golden ratio var(--border-grid) hairlines", () => {
    const gridSource = readFileSync(
      resolve(root, "src/components/os/EditorialGridBackdrop.astro"),
      "utf8",
    );
    expect(gridSource).toContain("quietMode");
    expect(gridSource).toContain("!quietMode");
    expect(gridSource).toContain("var(--border-grid)");
  });

  it("enforces BaseLayout fullBleed/chapters anti-overlap guardrails and preserves R1 <head> contracts", () => {
    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");
    const enIndex = readFileSync(resolve(root, "src/pages/index.astro"), "utf8");
    const zhIndex = readFileSync(resolve(root, "src/pages/zh/index.astro"), "utf8");
    const homeLanding = readFileSync(resolve(root, "src/components/HomeLanding.astro"), "utf8");

    expect(baseLayout).toContain("fullBleed?: boolean");
    expect(baseLayout).toContain("chapters?: readonly EditorialChapter[]");
    expect(baseLayout).toContain("max-w-6xl");
    expect(baseLayout).toContain("xl:pl-56");
    expect(baseLayout).toContain('data-slot="replay-boot"');
    expect(baseLayout).toContain("<OsMenuBar");
    expect(baseLayout).toContain("<EditorialGridBackdrop");
    expect(baseLayout).toContain("<RomanChapterNav");
    expect(baseLayout).toContain('<ReplayBootButton slot="replay-boot"');
    expect(baseLayout).toContain(
      '<html lang={htmlLang} data-theme="light" data-desktop-pattern="periwinkle">',
    );
    expect(baseLayout).toContain('<meta name="theme-color" content="#DDDDDD" />');
    expect(baseLayout).toContain("/images/boot/crt-monitor-studio.webp");
    expect(baseLayout).toContain("2600");
    expect(baseLayout).toContain('transition:persist="cursor-layer"');
    expect(baseLayout).toContain("<CrtBootOverlay client:load");
    expect(baseLayout).not.toContain("w-screen");
    expect(baseLayout).not.toContain("50vw");

    for (const indexSource of [enIndex, zhIndex]) {
      expect(indexSource).toContain("fullBleed={true}");
      expect(indexSource).toContain("chapters={chapters}");
      expect(indexSource).toContain('id: "manifesto", roman: "I"');
      expect(indexSource).toContain('id: "products", roman: "II"');
      expect(indexSource).toContain('id: "writing", roman: "III"');
      expect(indexSource).toContain('id: "colophon", roman: "IV"');
    }

    // HomeLanding 4-chapter narrative + dark theater + asymmetric 7:5/5:7 grid + dual-theme atelier sketch
    expect(homeLanding).toContain('id="manifesto"');
    expect(homeLanding).toContain('id="products"');
    expect(homeLanding).toContain('id="writing"');
    expect(homeLanding).toContain('id="colophon"');
    expect(homeLanding).toContain("editorial-theater");
    expect(homeLanding).toContain("os-window");
    expect(homeLanding).toContain("os-window-titlebar");
    expect(homeLanding).toContain("lg:col-span-7");
    expect(homeLanding).toContain("lg:col-span-5");
    expect(homeLanding).toContain("max-w-6xl");
    expect(homeLanding).toContain("xl:pl-56");
    expect(homeLanding).toContain("/images/atelier/atelier-sketch-hero.webp");
    expect(homeLanding).toContain("mix-blend-mode: multiply");
    expect(homeLanding).toContain("mix-blend-mode: screen");
    expect(homeLanding).toContain("invert(1)");
    expect(homeLanding).not.toContain("w-screen");
    expect(homeLanding).not.toContain("50vw");
  });

  it("renders PhaseStatusBadge cleanly in both explicit-label and legacy i18n modes", () => {
    const explicitHtml = renderToStaticMarkup(
      createElement(PhaseStatusBadge, { label: "Released", tone: "active" }),
    );
    expect(explicitHtml).toContain("os-pill");
    expect(explicitHtml).toContain("Released");
    expect(explicitHtml).not.toContain("mirror-");

    const homeMessages = pickNamespaceMessages("en", "home");
    const legacyHtml = renderToStaticMarkup(
      createElement(PhaseStatusBadge, { messages: homeMessages, localeLabel: "EN" }),
    );
    expect(legacyHtml).toContain("Everyday AI · EN");
  });

  it("removes all mirror-* classes and via-white/30 plastic sheen across every P4-R3 file", () => {
    for (const relPath of R3_TOUCHED_SOURCES) {
      const content = readFileSync(resolve(root, relPath), "utf8");
      expect(content, `${relPath} must not contain legacy mirror-* classes`).not.toMatch(
        /\bmirror-[a-z-]+/,
      );
      expect(content, `${relPath} must not contain via-white/30 plastic highlight`).not.toContain(
        "via-white/30",
      );
    }
  });

  it("ships atelier-sketch-hero.webp at exact 1376x768 resolution and <= 120KB", () => {
    const assetPath = resolve(root, "public/images/atelier/atelier-sketch-hero.webp");
    expect(existsSync(assetPath)).toBe(true);

    const sizeBytes = statSync(assetPath).size;
    expect(sizeBytes).toBeGreaterThan(1024);
    expect(sizeBytes).toBeLessThanOrEqual(120 * 1024);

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
});
