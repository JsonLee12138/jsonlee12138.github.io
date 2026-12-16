import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import enCard from "../src/locales/en/card.json";
import enCommon from "../src/locales/en/common.json";
import enEditorial from "../src/locales/en/editorial.json";
import enHome from "../src/locales/en/home.json";
import zhCard from "../src/locales/zh/card.json";
import zhCommon from "../src/locales/zh/common.json";
import zhEditorial from "../src/locales/zh/editorial.json";
import zhHome from "../src/locales/zh/home.json";
import {
  LOCALE_STORAGE_KEY,
  buildArticleLocaleSwitchPaths,
  createTranslator,
  localePath,
  pickNamespaceMessages,
  resolveAutoRedirectTarget,
  resolveLocaleSwitchTarget,
  resolvePreferredLocale,
  resolveSectionFromSubpath,
  stripLocalePrefix,
} from "../src/i18n";
import { createIslandTranslator } from "../src/i18n/react";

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

describe("x18n lightweight runtime & bilingual routing", () => {
  it("keeps en and zh locale keys in parity across all namespaces", () => {
    expect(collectLeafKeys(enCommon)).toEqual(collectLeafKeys(zhCommon));
    expect(collectLeafKeys(enHome)).toEqual(collectLeafKeys(zhHome));
    expect(collectLeafKeys(enEditorial)).toEqual(collectLeafKeys(zhEditorial));
    expect(collectLeafKeys(enCard)).toEqual(collectLeafKeys(zhCard));
  });

  it("keeps React island translator decoupled from server locale JSON runtime imports", () => {
    const reactModule = readFileSync(resolve(root, "src/i18n/react.ts"), "utf8");
    expect(reactModule).toContain('./format"');
    expect(reactModule).not.toMatch(/import\s+(?!type\b)[^;]*from\s+["']\.\/index["']/);
  });

  it("resolves dotted keys and interpolates {param} placeholders", () => {
    const tEn = createTranslator("en");
    const tZh = createTranslator("zh");

    expect(tEn("common.nav.products")).toBe("Products");
    expect(tZh("common.nav.products")).toBe("产品");
    expect(tEn("common.footer.copyright", { year: 2026 })).toBe("© 2026 JsonLee");
    expect(tZh("home.hero.status", { localeLabel: "ZH" })).toContain("ZH");
  });

  it("slices a single namespace with full dotted keys for React islands", () => {
    const homeMessages = pickNamespaceMessages("en", "home");
    const keys = Object.keys(homeMessages);

    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => key.startsWith("home."))).toBe(true);
    expect(keys.some((key) => key.startsWith("common."))).toBe(false);

    const t = createIslandTranslator(homeMessages);
    expect(t("home.hero.status", { localeLabel: "EN" })).toContain("EN");

    const enCardMessages = pickNamespaceMessages("en", "card");
    const zhCardMessages = pickNamespaceMessages("zh", "card");
    const enCardKeys = Object.keys(enCardMessages);
    const zhCardKeys = Object.keys(zhCardMessages);
    expect(enCardKeys.length).toBeGreaterThan(0);
    expect(enCardKeys.every((key) => key.startsWith("card."))).toBe(true);
    expect(enCardKeys.some((key) => key.startsWith("home."))).toBe(false);
    expect(enCardKeys.sort()).toEqual(zhCardKeys.sort());

    const tCardEn = createIslandTranslator(enCardMessages);
    const tCardZh = createIslandTranslator(zhCardMessages);
    expect(tCardEn("card.qr.copiedToast", { label: "JsonLee12138" })).toBe("Copied JsonLee12138");
    expect(tCardZh("card.qr.copiedToast", { label: "JsonLee12138" })).toBe("已复制 JsonLee12138");
    expect(tCardEn("card.owner.siteQrHint")).toContain("jsonlee12138.com");
    expect(tCardZh("card.owner.siteQrHint")).toContain("jsonlee12138.com");
  });

  it("builds bilingual routes without /en prefix", () => {
    expect(localePath("en")).toBe("/");
    expect(localePath("zh")).toBe("/zh");
    expect(localePath("en", "products")).toBe("/products");
    expect(localePath("zh", "/products/")).toBe("/zh/products");
  });

  it("parses locale and section from pathnames", () => {
    expect(stripLocalePrefix("/")).toEqual({ locale: "en", subpath: "" });
    expect(stripLocalePrefix("/zh")).toEqual({ locale: "zh", subpath: "" });
    expect(stripLocalePrefix("/zh/")).toEqual({ locale: "zh", subpath: "" });
    expect(stripLocalePrefix("/weekly/001")).toEqual({ locale: "en", subpath: "weekly/001" });
    expect(stripLocalePrefix("/zh/essays/quiet-ai/")).toEqual({
      locale: "zh",
      subpath: "essays/quiet-ai",
    });

    expect(resolveSectionFromSubpath("weekly/001")).toBe("weekly");
    expect(resolveSectionFromSubpath("essays/quiet-ai")).toBe("essays");
    expect(resolveSectionFromSubpath("products/ruum")).toBe("products");
    expect(resolveSectionFromSubpath("")).toBeNull();
  });

  it("switches bilingual equivalent routes and degrades monolingual articles to target section list", () => {
    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "en",
        targetLocale: "zh",
        subpath: "",
      }),
    ).toEqual({
      href: "/zh",
      isFallback: false,
      targetLocale: "zh",
    });

    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "zh",
        targetLocale: "en",
        subpath: "products/ruum",
      }),
    ).toEqual({
      href: "/products/ruum",
      isFallback: false,
      targetLocale: "en",
    });

    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "en",
        targetLocale: "zh",
        subpath: "weekly/001",
        hasTargetTranslation: false,
      }),
    ).toEqual({
      href: "/zh/weekly",
      isFallback: true,
      targetLocale: "zh",
    });

    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "zh",
        targetLocale: "en",
        subpath: "",
        hasTargetTranslation: false,
        sectionFallback: "essays",
      }),
    ).toEqual({
      href: "/essays",
      isFallback: true,
      targetLocale: "en",
    });
  });

  it("connects buildArticleLocaleSwitchPaths -> resolveLocaleSwitchTarget for translated and monolingual articles", () => {
    const entries = [
      { slug: "quiet-everyday-ai", locale: "en" as const, translationKey: "essay-001" },
      { slug: "quiet-everyday-ai-zh", locale: "zh" as const, translationKey: "essay-001" },
      { slug: "only-chinese-note", locale: "zh" as const },
    ];

    const translatedCtx = buildArticleLocaleSwitchPaths({
      section: "essays",
      entry: entries[0],
      allEntries: entries,
    });
    expect(translatedCtx).toEqual({
      section: "essays",
      alternatePaths: {
        en: "/essays/quiet-everyday-ai",
        zh: "/zh/essays/quiet-everyday-ai-zh",
      },
      hasTargetTranslation: true,
    });
    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "en",
        targetLocale: "zh",
        alternatePaths: translatedCtx.alternatePaths,
        hasTargetTranslation: translatedCtx.hasTargetTranslation,
        sectionFallback: translatedCtx.section,
      }),
    ).toEqual({
      href: "/zh/essays/quiet-everyday-ai-zh",
      isFallback: false,
      targetLocale: "zh",
    });

    const monolingualCtx = buildArticleLocaleSwitchPaths({
      section: "essays",
      entry: entries[2],
      allEntries: entries,
    });
    expect(monolingualCtx).toEqual({
      section: "essays",
      alternatePaths: {
        zh: "/zh/essays/only-chinese-note",
      },
      hasTargetTranslation: false,
    });
    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "zh",
        targetLocale: "en",
        alternatePaths: monolingualCtx.alternatePaths,
        hasTargetTranslation: monolingualCtx.hasTargetTranslation,
        sectionFallback: monolingualCtx.section,
      }),
    ).toEqual({
      href: "/essays",
      isFallback: true,
      targetLocale: "en",
    });
  });

  it("matches ruum-site system-language detection and respects manual locale preference", () => {
    expect(LOCALE_STORAGE_KEY).toBe("blog:locale");

    expect(
      resolvePreferredLocale({
        savedLocale: "en",
        browserLanguages: ["zh-CN", "en-US"],
      }),
    ).toBe("en");

    expect(
      resolvePreferredLocale({
        savedLocale: "zh",
        browserLanguages: ["en-US"],
      }),
    ).toBe("zh");

    expect(
      resolvePreferredLocale({
        savedLocale: null,
        browserLanguages: ["zh-CN", "en-US"],
      }),
    ).toBe("zh");

    expect(
      resolvePreferredLocale({
        savedLocale: null,
        browserLanguages: ["zh-TW"],
      }),
    ).toBe("zh");

    expect(
      resolvePreferredLocale({
        savedLocale: null,
        browserLanguages: ["ja-JP", "zh-Hans"],
      }),
    ).toBe("zh");

    expect(
      resolvePreferredLocale({
        savedLocale: null,
        browserLanguages: ["en-US", "en"],
      }),
    ).toBe("en");

    expect(
      resolveAutoRedirectTarget({
        currentLocale: "en",
        preferredLocale: "zh",
        hasTargetTranslation: true,
        targetHref: "/zh/essays/hello-jsonlee12138-zh",
      }),
    ).toBe("/zh/essays/hello-jsonlee12138-zh");

    expect(
      resolveAutoRedirectTarget({
        currentLocale: "en",
        preferredLocale: "zh",
        hasTargetTranslation: false,
        targetHref: "/zh/essays",
      }),
    ).toBeNull();

    expect(
      resolveAutoRedirectTarget({
        currentLocale: "en",
        preferredLocale: "en",
        hasTargetTranslation: true,
        targetHref: "/zh",
      }),
    ).toBeNull();

    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");
    const menuBar = readFileSync(resolve(root, "src/components/os/OsMenuBar.astro"), "utf8");
    expect(baseLayout).toContain("LOCALE_STORAGE_KEY");
    expect(baseLayout).toContain("window.location.replace");
    expect(baseLayout).toContain("navigator.webdriver");
    expect(menuBar).toContain("data-locale-choice={switchLocale}");
  });
});
