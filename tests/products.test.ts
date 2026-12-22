import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import enHome from "../src/locales/en/home.json";
import enProducts from "../src/locales/en/products.json";
import zhHome from "../src/locales/zh/home.json";
import zhProducts from "../src/locales/zh/products.json";
import { createTranslator } from "../src/i18n";
import {
  ProductVisualStage,
  normalizeAspectRatio,
  readDocumentStageTheme,
  resolveStageSurfaceAndMedia,
  resolveVisualStageMode,
} from "../src/components/visual/ProductVisualStage";
import {
  buildProductExternalLinks,
  filterProducts,
  getProductBilingualPaths,
  getProductPath,
  getProductStatusLabel,
  productFrontmatterSchema,
  resolveProductLocaleSwitch,
  sortProducts,
  type ProductEntryLike,
} from "../src/lib/products";

const root = resolve(import.meta.dirname, "..");
const PRODUCT_SLUGS = ["ruum", "tuulik", "lernstoff", "jolio", "jolio-noel"] as const;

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

function parseScalar(raw: string): string | number | boolean {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function parseSimpleFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Missing YAML frontmatter block");
  }
  const lines = match[1].split(/\r?\n/);
  const data: Record<string, unknown> = {};
  let currentKey: string | null = null;
  let currentMode: "object" | "array" | null = null;

  for (const line of lines) {
    if (!line.trim()) continue;
    const listMatch = line.match(/^\s+-\s+(.*)$/);
    if (listMatch && currentKey && currentMode === "array") {
      (data[currentKey] as unknown[]).push(parseScalar(listMatch[1]));
      continue;
    }

    const nestedMatch = line.match(/^\s+([a-zA-Z0-9_]+):\s*(.*)$/);
    if (nestedMatch && currentKey && currentMode === "object") {
      (data[currentKey] as Record<string, unknown>)[nestedMatch[1]] = parseScalar(nestedMatch[2]);
      continue;
    }

    const topMatch = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!topMatch) continue;
    const [, key, rest] = topMatch;
    if (rest.trim() === "") {
      currentKey = key;
      // Peek next non-empty line to distinguish array vs object
      const currentIdx = lines.indexOf(line);
      const nextLine = lines.slice(currentIdx + 1).find((l) => l.trim().length > 0) ?? "";
      if (/^\s+-\s+/.test(nextLine)) {
        currentMode = "array";
        data[key] = [];
      } else {
        currentMode = "object";
        data[key] = {};
      }
    } else {
      currentKey = null;
      currentMode = null;
      data[key] = parseScalar(rest);
    }
  }

  return { data, body: match[2] };
}

describe("products collection, bilingual mapping, and visual stage contracts", () => {
  it("keeps en and zh keys in parity for home and products namespaces", () => {
    expect(collectLeafKeys(enProducts)).toEqual(collectLeafKeys(zhProducts));
    expect(collectLeafKeys(enHome)).toEqual(collectLeafKeys(zhHome));
  });

  it("enforces non-empty valid screenshotDark in productFrontmatterSchema", () => {
    const validSample = {
      slug: "ruum",
      locale: "en",
      name: "Ruum",
      tagline: "Fast disk space analyzer",
      status: "released",
      order: 1,
      featured: true,
      category: "Desktop Utility",
      platforms: ["macOS"],
      links: { website: "https://ruum.jsonlee12138.com/" },
      screenshotDark: "/images/products/ruum-dark.webp",
      highlights: ["Fast Treemap rendering"],
      publishedAt: "2026-11-15",
    };

    expect(productFrontmatterSchema.safeParse(validSample).success).toBe(true);
    const { order: _omittedOrder, ...withoutOrder } = validSample;
    expect(productFrontmatterSchema.safeParse(withoutOrder).success).toBe(true);
    expect(productFrontmatterSchema.safeParse({ ...validSample, screenshotDark: "" }).success).toBe(
      false,
    );
    expect(
      productFrontmatterSchema.safeParse({ ...validSample, screenshotDark: "   " }).success,
    ).toBe(false);
    expect(
      productFrontmatterSchema.safeParse({
        ...validSample,
        screenshotDark: "relative/path.webp",
      }).success,
    ).toBe(false);
    expect(
      productFrontmatterSchema.safeParse({
        ...validSample,
        screenshotDark: "//evil.example.com/a.webp",
      }).success,
    ).toBe(false);
    expect(
      productFrontmatterSchema.safeParse({
        ...validSample,
        links: { website: "javascript:alert(1)" },
      }).success,
    ).toBe(false);
  });

  it("validates all 10 bilingual product MDX entries and corresponding WebP files", () => {
    const parsedEntries: ProductEntryLike[] = [];

    for (const locale of ["en", "zh"] as const) {
      for (const slug of PRODUCT_SLUGS) {
        const mdxPath = resolve(root, `src/content/products/${locale}/${slug}.mdx`);
        expect(existsSync(mdxPath), `Missing MDX file: ${mdxPath}`).toBe(true);

        const raw = readFileSync(mdxPath, "utf8");
        const { data, body } = parseSimpleFrontmatter(raw);
        const validated = productFrontmatterSchema.parse(data);

        expect(validated.slug).toBe(slug);
        expect(validated.locale).toBe(locale);
        expect(validated.featured).toBe(true);

        const darkAssetPath = resolve(root, "public", validated.screenshotDark.replace(/^\//, ""));
        expect(existsSync(darkAssetPath), `Missing dark screenshot: ${darkAssetPath}`).toBe(true);

        if (validated.screenshotLight) {
          const lightAssetPath = resolve(
            root,
            "public",
            validated.screenshotLight.replace(/^\//, ""),
          );
          expect(existsSync(lightAssetPath), `Missing light screenshot: ${lightAssetPath}`).toBe(
            true,
          );
        }

        if (slug === "tuulik") {
          const combined = `${validated.tagline}\n${validated.highlights.join("\n")}\n${body}`;
          expect(combined).not.toMatch(/\bTLS\b|daemon health|process health/i);
        }

        parsedEntries.push({ id: `${locale}/${slug}`, data: validated });
      }
    }

    const enSorted = filterProducts(parsedEntries, { locale: "en", featuredOnly: true });
    const zhSorted = filterProducts(parsedEntries, { locale: "zh", featuredOnly: true });
    expect(enSorted.map((entry) => entry.data.slug)).toEqual([
      "jolio-noel",
      "tuulik",
      "jolio",
      "lernstoff",
      "ruum",
    ]);
    expect(zhSorted.map((entry) => entry.data.slug)).toEqual([
      "jolio-noel",
      "tuulik",
      "jolio",
      "lernstoff",
      "ruum",
    ]);
  });

  it("sorts, filters, and maps bilingual product routes accurately", () => {
    const sampleEntries: ProductEntryLike[] = [
      {
        data: productFrontmatterSchema.parse({
          slug: "b-tool",
          locale: "en",
          name: "B Tool",
          tagline: "B",
          status: "beta",
          order: 2,
          featured: false,
          category: "Utility",
          platforms: ["CLI"],
          links: {},
          screenshotDark: "/images/products/lernstoff-dark.webp",
          highlights: ["H1"],
          publishedAt: "2026-11-02",
        }),
      },
      {
        data: productFrontmatterSchema.parse({
          slug: "a-tool",
          locale: "en",
          name: "A Tool",
          tagline: "A",
          status: "released",
          order: 1,
          featured: true,
          category: "Utility",
          platforms: ["macOS"],
          links: {},
          screenshotDark: "/images/products/ruum-dark.webp",
          highlights: ["H1"],
          publishedAt: "2026-11-01",
        }),
      },
      {
        data: productFrontmatterSchema.parse({
          slug: "a-tool",
          locale: "zh",
          name: "A 工具",
          tagline: "A",
          status: "released",
          order: 1,
          featured: true,
          category: "工具",
          platforms: ["macOS"],
          links: {},
          screenshotDark: "/images/products/ruum-dark.webp",
          highlights: ["H1"],
          publishedAt: "2026-11-01",
        }),
      },
    ];

    expect(sortProducts(sampleEntries).map((e) => `${e.data.locale}:${e.data.slug}`)).toEqual([
      "en:b-tool",
      "en:a-tool",
      "zh:a-tool",
    ]);
    expect(filterProducts(sampleEntries, { locale: "en", featuredOnly: true })).toHaveLength(1);
    expect(getProductPath("en", "ruum")).toBe("/products/ruum");
    expect(getProductPath("zh", "ruum")).toBe("/zh/products/ruum");
    expect(getProductBilingualPaths("tuulik")).toEqual({
      en: "/products/tuulik",
      zh: "/zh/products/tuulik",
    });

    expect(resolveProductLocaleSwitch("a-tool", "en", sampleEntries)).toEqual({
      alternatePaths: { en: "/products/a-tool", zh: "/zh/products/a-tool" },
      hasTargetTranslation: true,
    });
    expect(resolveProductLocaleSwitch("b-tool", "en", sampleEntries)).toEqual({
      alternatePaths: { en: "/products/b-tool" },
      hasTargetTranslation: false,
    });
  });

  it("maps product status labels and external links for both locales", () => {
    const tEn = createTranslator("en");
    const tZh = createTranslator("zh");

    expect(getProductStatusLabel(tEn, "released")).toBe("Released");
    expect(getProductStatusLabel(tEn, "beta")).toBe("Beta");
    expect(getProductStatusLabel(tEn, "building")).toBe("Building");
    expect(getProductStatusLabel(tEn, "archived")).toBe("Archived");

    expect(getProductStatusLabel(tZh, "released")).toBe("已发布");
    expect(getProductStatusLabel(tZh, "building")).toBe("持续打磨中");

    expect(
      buildProductExternalLinks(tEn, {
        website: "https://ruum.jsonlee12138.com/",
        github: "https://github.com/JsonLee12138/Ruum",
        docs: "https://docs.example.com",
        download: "https://download.example.com",
      }).map((l) => l.label),
    ).toEqual(["Official Website", "GitHub Repository", "Documentation", "Download"]);
  });

  it("guards ProductVisualStage against static Rive bundle imports, plastic glare, and enforces light SSR default", () => {
    const source = readFileSync(
      resolve(root, "src/components/visual/ProductVisualStage.tsx"),
      "utf8",
    );
    expect(source).not.toContain("@rive-app/canvas-lite");
    expect(source).not.toContain("via-white/30");
    expect(source).not.toContain("mirror-");
    expect(source).not.toContain("radial-gradient(");
    expect(source).not.toContain("backdrop-filter");
    expect(source).toContain("riveLoader");
    expect(source).toContain("css-specular");
    expect(source).toContain("video-sequence");
    expect(source).toContain("object-contain");
    expect(source).toContain("prefers-reduced-motion: reduce");
    expect(source).toContain("IntersectionObserver");
    expect(source).toContain("visibilitychange");
    expect(source).toContain('data-platinum-frame="true"');

    // SSR default theme resolves to light when document is unavailable
    expect(readDocumentStageTheme()).toBe("light");

    const lightSsrHtml = renderToStaticMarkup(
      createElement(ProductVisualStage, {
        name: "Ruum",
        alt: "Ruum preview",
        screenshotDark: "/images/products/ruum-dark.webp",
        screenshotLight: "/images/products/ruum-light.webp",
      }),
    );
    expect(lightSsrHtml).toContain('data-stage-surface="light"');
    expect(lightSsrHtml).toContain('data-platinum-frame="true"');
    expect(lightSsrHtml).toContain('src="/images/products/ruum-light.webp"');
    expect(lightSsrHtml).not.toContain("via-white/30");

    const darkOnlySsrHtml = renderToStaticMarkup(
      createElement(ProductVisualStage, {
        name: "Tuulik",
        alt: "Tuulik preview",
        screenshotDark: "/images/products/tuulik-dark.webp",
      }),
    );
    expect(darkOnlySsrHtml).toContain('data-stage-surface="dark"');
    expect(darkOnlySsrHtml).toContain('data-platinum-frame="true"');
    expect(darkOnlySsrHtml).toContain('src="/images/products/tuulik-dark.webp"');

    // Product gallery & detail routes use Platinum windows, backToDesktop nav, and zero .editorial-theater
    for (const relPath of [
      "src/pages/products/index.astro",
      "src/pages/products/[slug].astro",
      "src/pages/zh/products/index.astro",
      "src/pages/zh/products/[slug].astro",
    ]) {
      const pageSrc = readFileSync(resolve(root, relPath), "utf8");
      expect(pageSrc, `${relPath} must use Platinum .mac-window`).toContain("mac-window");
      expect(pageSrc, `${relPath} must render 6-stripe titlebar`).toContain(
        "mac-window-titlebar-stripes",
      );
      expect(pageSrc, `${relPath} must link back to desktop`).toContain(
        't("products.detail.backToDesktop")',
      );
      expect(pageSrc, `${relPath} must not contain legacy editorial-theater`).not.toContain(
        "editorial-theater",
      );
    }
  });

  it("resolves ProductVisualStage surface, light/dark media, aspect ratio, and fallback modes deterministically", () => {
    expect(normalizeAspectRatio()).toBe("16 / 10");
    expect(normalizeAspectRatio("16/9")).toBe("16 / 9");
    expect(normalizeAspectRatio("invalid")).toBe("16 / 10");

    // Ruum in dark vs light mode
    expect(
      resolveStageSurfaceAndMedia({
        theme: "dark",
        screenshotDark: "/images/products/ruum-dark.webp",
        screenshotLight: "/images/products/ruum-light.webp",
      }),
    ).toEqual({
      useLightAsset: false,
      surface: "dark",
      activeScreenshot: "/images/products/ruum-dark.webp",
      fallbackPoster: "/images/products/ruum-dark.webp",
    });

    expect(
      resolveStageSurfaceAndMedia({
        theme: "light",
        screenshotDark: "/images/products/ruum-dark.webp",
        screenshotLight: "/images/products/ruum-light.webp",
        poster: "/images/products/ruum-dark.webp",
      }),
    ).toEqual({
      useLightAsset: true,
      surface: "light",
      activeScreenshot: "/images/products/ruum-light.webp",
      fallbackPoster: "/images/products/ruum-light.webp",
    });

    // Product without screenshotLight keeps intentional dark mirror frame in light theme
    expect(
      resolveStageSurfaceAndMedia({
        theme: "light",
        screenshotDark: "/images/products/tuulik-dark.webp",
      }),
    ).toEqual({
      useLightAsset: false,
      surface: "dark",
      activeScreenshot: "/images/products/tuulik-dark.webp",
      fallbackPoster: "/images/products/tuulik-dark.webp",
    });

    // Rive mode resolution & fallbacks
    expect(
      resolveVisualStageMode({
        slotType: "rive",
        slotSrc: "/animations/ruum.riv",
        reducedMotion: false,
        hasRiveLoader: true,
        riveReady: true,
        riveFailed: false,
        videoFailed: false,
      }),
    ).toEqual({
      canAttemptRive: true,
      canRenderVideo: false,
      activeMode: "rive",
    });

    expect(
      resolveVisualStageMode({
        slotType: "rive",
        slotSrc: "/animations/ruum.riv",
        reducedMotion: false,
        hasRiveLoader: false,
        riveReady: false,
        riveFailed: false,
        videoFailed: false,
      }).activeMode,
    ).toBe("static-fallback");

    expect(
      resolveVisualStageMode({
        slotType: "rive",
        slotSrc: "/animations/ruum.riv",
        reducedMotion: true,
        hasRiveLoader: true,
        riveReady: true,
        riveFailed: false,
        videoFailed: false,
      }),
    ).toEqual({
      canAttemptRive: false,
      canRenderVideo: false,
      activeMode: "static-fallback",
    });

    expect(
      resolveVisualStageMode({
        slotType: "rive",
        slotSrc: "/animations/ruum.riv",
        reducedMotion: false,
        hasRiveLoader: true,
        riveReady: false,
        riveFailed: true,
        videoFailed: false,
      }),
    ).toEqual({
      canAttemptRive: false,
      canRenderVideo: false,
      activeMode: "static-fallback",
    });

    // Video sequence resolution & fallbacks
    expect(
      resolveVisualStageMode({
        slotType: "video-sequence",
        slotSrc: "/videos/tuulik.webm",
        reducedMotion: false,
        hasRiveLoader: false,
        riveReady: false,
        riveFailed: false,
        videoFailed: false,
      }),
    ).toEqual({
      canAttemptRive: false,
      canRenderVideo: true,
      activeMode: "video-sequence",
    });

    expect(
      resolveVisualStageMode({
        slotType: "video-sequence",
        slotSrc: "/videos/tuulik.webm",
        reducedMotion: false,
        hasRiveLoader: false,
        riveReady: false,
        riveFailed: false,
        videoFailed: true,
      }),
    ).toEqual({
      canAttemptRive: false,
      canRenderVideo: false,
      activeMode: "static-fallback",
    });
  });
});
