import { describe, expect, it } from "vitest";
import enCommon from "../src/locales/en/common.json";
import enHome from "../src/locales/en/home.json";
import zhCommon from "../src/locales/zh/common.json";
import zhHome from "../src/locales/zh/home.json";
import { createTranslator, localePath, pickNamespaceMessages } from "../src/i18n";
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

describe("x18n lightweight runtime", () => {
  it("keeps en and zh locale keys in parity", () => {
    expect(collectLeafKeys(enCommon)).toEqual(collectLeafKeys(zhCommon));
    expect(collectLeafKeys(enHome)).toEqual(collectLeafKeys(zhHome));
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
});
