import { describe, expect, it } from "vitest";
import enCommon from "../src/locales/en/common.json";
import enEditorial from "../src/locales/en/editorial.json";
import enHome from "../src/locales/en/home.json";
import zhCommon from "../src/locales/zh/common.json";
import zhEditorial from "../src/locales/zh/editorial.json";
import zhHome from "../src/locales/zh/home.json";
import {
  buildArticleLocaleSwitchPaths,
  createTranslator,
  localePath,
  pickNamespaceMessages,
  resolveLocaleSwitchTarget,
  resolveSectionFromSubpath,
  stripLocalePrefix,
} from "../src/i18n";
import { createIslandTranslator } from "../src/i18n/react";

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

    // Monolingual EN weekly issue switching to ZH degrades gracefully to /zh/weekly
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

    // Monolingual ZH essay switching to EN degrades gracefully to /essays
    expect(
      resolveLocaleSwitchTarget({
        currentLocale: "zh",
        targetLocale: "en",
        subpath: "essays/local-first-notes",
        hasTargetTranslation: false,
      }),
    ).toEqual({
      href: "/essays",
      isFallback: true,
      targetLocale: "en",
    });
  });

  it("maps translationKey articles across locales and falls back when untranslated", () => {
    const entries = [
      { slug: "quiet-everyday-ai", locale: "en" as const, translationKey: "essay-001" },
      { slug: "quiet-everyday-ai-zh", locale: "zh" as const, translationKey: "essay-001" },
      { slug: "only-chinese-note", locale: "zh" as const },
    ];

    expect(
      buildArticleLocaleSwitchPaths({
        section: "essays",
        entry: entries[0],
        allEntries: entries,
      }),
    ).toEqual({
      en: "/essays/quiet-everyday-ai",
      zh: "/zh/essays/quiet-everyday-ai-zh",
    });

    expect(
      buildArticleLocaleSwitchPaths({
        section: "essays",
        entry: entries[2],
        allEntries: entries,
      }),
    ).toEqual({
      en: "/essays",
      zh: "/zh/essays/only-chinese-note",
    });
  });
});
