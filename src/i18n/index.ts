import enCard from "../locales/en/card.json";
import enCommon from "../locales/en/common.json";
import enComments from "../locales/en/comments.json";
import enCursors from "../locales/en/cursors.json";
import enEditorial from "../locales/en/editorial.json";
import enHome from "../locales/en/home.json";
import enProducts from "../locales/en/products.json";
import zhCard from "../locales/zh/card.json";
import zhCommon from "../locales/zh/common.json";
import zhComments from "../locales/zh/comments.json";
import zhCursors from "../locales/zh/cursors.json";
import zhEditorial from "../locales/zh/editorial.json";
import zhHome from "../locales/zh/home.json";
import zhProducts from "../locales/zh/products.json";
import { interpolateMessage } from "./format";
import {
  LOCALE_STORAGE_KEY,
  resolveAutoRedirectTarget,
  resolvePreferredLocale,
} from "./locale-pref";
import type { DotPaths, Locale, TranslateFn } from "./types";

export {
  LOCALE_STORAGE_KEY,
  interpolateMessage,
  resolveAutoRedirectTarget,
  resolvePreferredLocale,
};
export type { Locale, TranslateFn };

export const LOCALES: readonly Locale[] = ["en", "zh"] as const;
export const SITE_SECTIONS = ["products", "weekly", "essays"] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];

const RESOURCES = {
  en: {
    card: enCard,
    common: enCommon,
    home: enHome,
    editorial: enEditorial,
    products: enProducts,
    cursors: enCursors,
    comments: enComments,
  },
  zh: {
    card: zhCard,
    common: zhCommon,
    home: zhHome,
    editorial: zhEditorial,
    products: zhProducts,
    cursors: zhCursors,
    comments: zhComments,
  },
} as const;

export type LocaleResourceTree = typeof RESOURCES.en;
export type Namespace = keyof LocaleResourceTree;
export type MessageKey = DotPaths<LocaleResourceTree>;

function resolveRawMessage(tree: Record<string, unknown>, key: string): string {
  const parts = key.split(".");
  let current: unknown = tree;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof current === "string" ? current : key;
}

export function createTranslator(locale: Locale): TranslateFn<LocaleResourceTree> {
  const dict = RESOURCES[locale] ?? RESOURCES.en;
  return <K extends MessageKey>(key: K, params?: Record<string, string | number>): string => {
    const raw = resolveRawMessage(dict as Record<string, unknown>, key);
    return interpolateMessage(raw, params);
  };
}

function flattenNamespace(
  obj: Record<string, unknown>,
  prefix: string,
  out: Record<string, string>,
): void {
  for (const [k, v] of Object.entries(obj)) {
    const next = `${prefix}.${k}`;
    if (typeof v === "string") {
      out[next] = v;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenNamespace(v as Record<string, unknown>, next, out);
    }
  }
}

export function pickNamespaceMessages<N extends Namespace>(
  locale: Locale,
  namespace: N,
): Partial<Record<MessageKey, string>> {
  const dict = RESOURCES[locale] ?? RESOURCES.en;
  const section = dict[namespace] as Record<string, unknown>;
  const out: Record<string, string> = {};
  flattenNamespace(section, namespace, out);
  return out as Partial<Record<MessageKey, string>>;
}

export function localePath(locale: Locale, subpath = ""): string {
  const clean = subpath.replace(/^\/+/, "").replace(/\/+$/, "");
  const prefix = locale === "en" ? "" : `/${locale}`;
  if (!clean) {
    return prefix || "/";
  }
  return `${prefix}/${clean}`;
}

export function stripLocalePrefix(pathname: string): { locale: Locale; subpath: string } {
  const clean = pathname.replace(/^\/+/, "").replace(/\/+$/, "");
  if (clean === "zh") {
    return { locale: "zh", subpath: "" };
  }
  if (clean.startsWith("zh/")) {
    return { locale: "zh", subpath: clean.slice(3) };
  }
  if (clean === "en") {
    return { locale: "en", subpath: "" };
  }
  if (clean.startsWith("en/")) {
    return { locale: "en", subpath: clean.slice(3) };
  }
  return { locale: "en", subpath: clean };
}

export function resolveSectionFromSubpath(subpath: string): SiteSection | null {
  const firstSegment = subpath.replace(/^\/+/, "").split("/")[0];
  return (SITE_SECTIONS as readonly string[]).includes(firstSegment)
    ? (firstSegment as SiteSection)
    : null;
}

export interface LocaleSwitchOptions {
  currentLocale: Locale;
  targetLocale: Locale;
  subpath?: string;
  alternatePaths?: Partial<Record<Locale, string>>;
  hasTargetTranslation?: boolean;
  sectionFallback?: SiteSection;
}

export interface LocaleSwitchResult {
  href: string;
  isFallback: boolean;
  targetLocale: Locale;
}

export function resolveLocaleSwitchTarget({
  targetLocale,
  subpath = "",
  alternatePaths,
  hasTargetTranslation = true,
  sectionFallback,
}: LocaleSwitchOptions): LocaleSwitchResult {
  const explicitTarget = alternatePaths?.[targetLocale];
  if (explicitTarget) {
    return {
      href: explicitTarget,
      isFallback: !hasTargetTranslation,
      targetLocale,
    };
  }

  if (!hasTargetTranslation) {
    const section = sectionFallback ?? resolveSectionFromSubpath(subpath);
    return {
      href: section ? localePath(targetLocale, section) : localePath(targetLocale),
      isFallback: true,
      targetLocale,
    };
  }

  return {
    href: localePath(targetLocale, subpath),
    isFallback: false,
    targetLocale,
  };
}

export interface TranslatableEntry {
  slug: string;
  locale: Locale;
  translationKey?: string;
}

export interface ArticleLocaleSwitchContext {
  section: SiteSection;
  alternatePaths: Partial<Record<Locale, string>>;
  hasTargetTranslation: boolean;
}

export function buildArticleLocaleSwitchPaths<T extends TranslatableEntry>(options: {
  section: SiteSection;
  entry: T;
  allEntries: readonly T[];
}): ArticleLocaleSwitchContext {
  const { section, entry, allEntries } = options;
  const selfPath = localePath(entry.locale, `${section}/${entry.slug}`);
  const otherLocale: Locale = entry.locale === "en" ? "zh" : "en";

  const matched = entry.translationKey
    ? allEntries.find(
        (candidate) =>
          candidate.locale === otherLocale && candidate.translationKey === entry.translationKey,
      )
    : undefined;

  if (matched) {
    const otherPath = localePath(otherLocale, `${section}/${matched.slug}`);
    return {
      section,
      alternatePaths:
        entry.locale === "en" ? { en: selfPath, zh: otherPath } : { en: otherPath, zh: selfPath },
      hasTargetTranslation: true,
    };
  }

  return {
    section,
    alternatePaths: { [entry.locale]: selfPath },
    hasTargetTranslation: false,
  };
}
