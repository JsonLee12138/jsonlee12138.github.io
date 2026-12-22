import { z } from "astro/zod";
import { localePath, type Locale, type LocaleResourceTree, type TranslateFn } from "../i18n";

export const PRODUCT_STATUSES = ["released", "beta", "building", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const VISUAL_SLOT_TYPES = ["css-specular", "rive", "video-sequence"] as const;
export type VisualSlotType = (typeof VISUAL_SLOT_TYPES)[number];

const nonEmptyMediaPathSchema = z
  .string()
  .trim()
  .min(1, "Screenshot path must not be empty")
  .refine(
    (value) => (value.startsWith("/") && !value.startsWith("//")) || value.startsWith("https://"),
    "Screenshot path must be a site-relative path starting with '/' or an HTTPS URL",
  );

export const productVisualSlotSchema = z.object({
  type: z.enum(VISUAL_SLOT_TYPES).default("css-specular"),
  src: nonEmptyMediaPathSchema.optional(),
  poster: nonEmptyMediaPathSchema.optional(),
  aspectRatio: z.string().trim().min(1).default("16/10"),
});

export const productLinksSchema = z.object({
  website: z.url({ protocol: /^https?$/ }).optional(),
  github: z.url({ protocol: /^https?$/ }).optional(),
  download: z.url({ protocol: /^https?$/ }).optional(),
  docs: z.url({ protocol: /^https?$/ }).optional(),
});

export const productFrontmatterSchema = z.object({
  slug: z.string().trim().min(1),
  locale: z.enum(["en", "zh"]),
  name: z.string().trim().min(1),
  tagline: z.string().trim().min(1),
  status: z.enum(PRODUCT_STATUSES),
  order: z.number().int().nonnegative().optional(),
  featured: z.boolean().default(false),
  category: z.string().trim().min(1),
  platforms: z.array(z.string().trim().min(1)).min(1),
  links: productLinksSchema,
  screenshotDark: nonEmptyMediaPathSchema,
  screenshotLight: nonEmptyMediaPathSchema.optional(),
  visualSlot: productVisualSlotSchema.optional(),
  highlights: z.array(z.string().trim().min(1)).min(1).max(6),
  publishedAt: z.string().trim().min(1),
});

export type ProductVisualSlot = z.infer<typeof productVisualSlotSchema>;
export type ProductLinks = z.infer<typeof productLinksSchema>;
export type ProductFrontmatter = z.infer<typeof productFrontmatterSchema>;

export interface ProductEntryLike {
  id?: string;
  data: ProductFrontmatter;
}

export interface ProductFilterOptions {
  locale?: Locale;
  featuredOnly?: boolean;
}

export function sortProducts<T extends ProductEntryLike>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => {
    const timeDiff = Date.parse(b.data.publishedAt) - Date.parse(a.data.publishedAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return a.data.slug.localeCompare(b.data.slug);
  });
}

export function filterProducts<T extends ProductEntryLike>(
  entries: readonly T[],
  options: ProductFilterOptions = {},
): T[] {
  const { locale, featuredOnly = false } = options;
  const filtered = entries.filter((entry) => {
    if (locale && entry.data.locale !== locale) {
      return false;
    }
    if (featuredOnly && !entry.data.featured) {
      return false;
    }
    return true;
  });
  return sortProducts(filtered);
}

export function getProductPath(locale: Locale, slug: string): string {
  const cleanSlug = slug.replace(/^\/+|\/+$/g, "");
  return localePath(locale, `products/${cleanSlug}`);
}

export function getProductBilingualPaths(slug: string): Record<Locale, string> {
  return {
    en: getProductPath("en", slug),
    zh: getProductPath("zh", slug),
  };
}

export interface ProductLocaleSwitchInfo {
  alternatePaths: Partial<Record<Locale, string>>;
  hasTargetTranslation: boolean;
}

export function resolveProductLocaleSwitch<T extends ProductEntryLike>(
  slug: string,
  currentLocale: Locale,
  allEntries: readonly T[],
): ProductLocaleSwitchInfo {
  const otherLocale: Locale = currentLocale === "en" ? "zh" : "en";
  const selfPath = getProductPath(currentLocale, slug);
  const hasCounterpart = allEntries.some(
    (entry) => entry.data.slug === slug && entry.data.locale === otherLocale,
  );

  if (hasCounterpart) {
    return {
      alternatePaths: getProductBilingualPaths(slug),
      hasTargetTranslation: true,
    };
  }

  return {
    alternatePaths: { [currentLocale]: selfPath },
    hasTargetTranslation: false,
  };
}

export function getProductStatusLabel(
  t: TranslateFn<LocaleResourceTree>,
  status: ProductStatus,
): string {
  switch (status) {
    case "released":
      return t("products.status.released");
    case "beta":
      return t("products.status.beta");
    case "building":
      return t("products.status.building");
    case "archived":
      return t("products.status.archived");
  }
}

export interface ProductLinkItem {
  key: "website" | "github" | "docs" | "download";
  label: string;
  href: string;
}

export function buildProductExternalLinks(
  t: TranslateFn<LocaleResourceTree>,
  links: ProductLinks,
): ProductLinkItem[] {
  const items: ProductLinkItem[] = [];
  if (links.website) {
    items.push({ key: "website", label: t("products.detail.website"), href: links.website });
  }
  if (links.github) {
    items.push({ key: "github", label: t("products.detail.github"), href: links.github });
  }
  if (links.docs) {
    items.push({ key: "docs", label: t("products.detail.docs"), href: links.docs });
  }
  if (links.download) {
    items.push({ key: "download", label: t("products.detail.download"), href: links.download });
  }
  return items;
}
