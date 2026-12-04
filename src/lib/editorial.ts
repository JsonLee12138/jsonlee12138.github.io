import { z } from "astro/zod";
import {
  buildArticleLocaleSwitchPaths,
  createTranslator,
  localePath,
  type ArticleLocaleSwitchContext,
  type Locale,
  type LocaleResourceTree,
  type TranslateFn,
} from "../i18n";

export const EDITORIAL_SECTIONS = ["weekly", "essays"] as const;
export type EditorialSection = (typeof EDITORIAL_SECTIONS)[number];

export const WEEKLY_VERDICTS = ["recommended", "worth-trying", "watch"] as const;
export type WeeklyVerdict = (typeof WEEKLY_VERDICTS)[number];

export const WEEKLY_PRICINGS = ["free", "open-source", "freemium", "paid"] as const;
export type WeeklyPricing = (typeof WEEKLY_PRICINGS)[number];

export const WEEKLY_GITHUB_SUBMIT_URL =
  "https://github.com/JsonLee12138/jsonlee12138.github.io/issues/new?labels=weekly-submission&title=%5BWeekly+Pick%5D+";

export const WEEKLY_GITHUB_DISCUSSIONS_URL =
  "https://github.com/JsonLee12138/jsonlee12138.github.io/discussions";

const ISO_DATE_OR_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/;

function isValidIsoCalendarDate(value: string): boolean {
  const match = ISO_DATE_OR_TIMESTAMP_RE.exec(value);
  if (!match || Number.isNaN(Date.parse(value))) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
  );
}

const isoDateStringSchema = z
  .string()
  .trim()
  .min(1, "Date must not be empty")
  .refine(isValidIsoCalendarDate, "Must be a valid ISO-8601 date or timestamp");

export const weeklyPickSchema = z.object({
  name: z.string().trim().min(1),
  url: z.url({ protocol: /^https?$/ }),
  verdict: z.enum(WEEKLY_VERDICTS),
  oneLiner: z.string().trim().min(1),
  pricing: z.enum(WEEKLY_PRICINGS).optional(),
});

export const weeklyFrontmatterSchema = z.object({
  issueNumber: z.number().int().positive(),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  locale: z.enum(["en", "zh"]),
  translationKey: z.string().trim().min(1).optional(),
  publishedAt: isoDateStringSchema,
  updatedAt: isoDateStringSchema.optional(),
  draft: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1)).default([]),
  picks: z.array(weeklyPickSchema).optional(),
  githubDiscussionTerm: z.string().trim().min(1).optional(),
});

export const essayFrontmatterSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  locale: z.enum(["en", "zh"]),
  translationKey: z.string().trim().min(1).optional(),
  publishedAt: isoDateStringSchema,
  updatedAt: isoDateStringSchema.optional(),
  draft: z.boolean().default(false),
  series: z.string().trim().min(1).optional(),
  tags: z.array(z.string().trim().min(1)).default([]),
  readingTimeOverride: z.number().int().positive().optional(),
  githubDiscussionTerm: z.string().trim().min(1).optional(),
});

export type WeeklyPick = z.infer<typeof weeklyPickSchema>;
export type WeeklyFrontmatter = z.infer<typeof weeklyFrontmatterSchema>;
export type EssayFrontmatter = z.infer<typeof essayFrontmatterSchema>;

export interface EditorialEntryBase<
  TData extends { locale: Locale; publishedAt: string; draft?: boolean; translationKey?: string },
> {
  id: string;
  body?: string;
  data: TData;
}

export type WeeklyEntryLike = EditorialEntryBase<WeeklyFrontmatter>;
export type EssayEntryLike = EditorialEntryBase<EssayFrontmatter>;

export function resolveEditorialSlug(id: string): string {
  return id
    .replace(/^(?:en|zh)\//, "")
    .replace(/\.mdx?$/i, "")
    .replace(/^\/+|\/+$/g, "");
}

export function getEditorialPath(section: EditorialSection, locale: Locale, slug: string): string {
  const cleanSlug = slug.replace(/^\/+|\/+$/g, "");
  return localePath(locale, `${section}/${cleanSlug}`);
}

export function formatIssueNumber(issueNumber: number): string {
  return `#${String(issueNumber).padStart(2, "0")}`;
}

export function isPublishedEntry<T extends { data: { draft?: boolean } }>(entry: T): boolean {
  return entry.data.draft !== true;
}

export function filterPublishedEntries<
  T extends { id: string; data: { locale: Locale; publishedAt: string; draft?: boolean } },
>(entries: readonly T[], options: { locale?: Locale } = {}): T[] {
  const { locale } = options;
  return sortEditorialEntries(
    entries.filter((entry) => {
      if (!isPublishedEntry(entry)) return false;
      if (locale && entry.data.locale !== locale) return false;
      return true;
    }),
  );
}

export function sortEditorialEntries<
  T extends { id: string; data: { publishedAt: string; issueNumber?: number } },
>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => {
    const timeDiff = Date.parse(b.data.publishedAt) - Date.parse(a.data.publishedAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    const issueA = a.data.issueNumber ?? 0;
    const issueB = b.data.issueNumber ?? 0;
    if (issueA !== issueB) {
      return issueB - issueA;
    }
    return a.id.localeCompare(b.id);
  });
}

export function estimateReadingTimeMinutes(content: string, overrideMinutes?: number): number {
  if (typeof overrideMinutes === "number" && overrideMinutes > 0) {
    return Math.ceil(overrideMinutes);
  }
  const stripped = content
    .replace(/^---[\s\S]*?---\s*/m, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();

  if (!stripped) {
    return 1;
  }

  const cjkMatches = stripped.match(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const nonCjkText = stripped
    .replace(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/g, " ")
    .trim();
  const wordCount = nonCjkText ? nonCjkText.split(/\s+/).filter(Boolean).length : 0;

  return Math.max(1, Math.ceil(cjkCount / 350 + wordCount / 200));
}

export interface EditorialDetailRoute<T> {
  slug: string;
  entry: T;
  isCrossLocaleFallback: boolean;
  contentLocale: Locale;
  originalHref?: string;
  switchContext: ArticleLocaleSwitchContext;
}

export function buildEditorialDetailRoutes<
  T extends EditorialEntryBase<{
    locale: Locale;
    publishedAt: string;
    draft?: boolean;
    translationKey?: string;
  }>,
>(
  section: EditorialSection,
  pageLocale: Locale,
  allEntries: readonly T[],
): EditorialDetailRoute<T>[] {
  const published = filterPublishedEntries(allEntries);
  const translatable = published.map((entry) => ({
    slug: resolveEditorialSlug(entry.id),
    locale: entry.data.locale,
    translationKey: entry.data.translationKey,
  }));

  const nativeEntries = published.filter((entry) => entry.data.locale === pageLocale);
  const nativeSlugs = new Set(nativeEntries.map((entry) => resolveEditorialSlug(entry.id)));
  const nativeTranslationKeys = new Set(
    nativeEntries
      .map((entry) => entry.data.translationKey)
      .filter((key): key is string => Boolean(key)),
  );

  const routes: EditorialDetailRoute<T>[] = [];

  for (const entry of nativeEntries) {
    const slug = resolveEditorialSlug(entry.id);
    const switchContext = buildArticleLocaleSwitchPaths({
      section,
      entry: {
        slug,
        locale: entry.data.locale,
        translationKey: entry.data.translationKey,
      },
      allEntries: translatable,
    });
    routes.push({
      slug,
      entry,
      isCrossLocaleFallback: false,
      contentLocale: entry.data.locale,
      switchContext,
    });
  }

  for (const entry of published) {
    if (entry.data.locale === pageLocale) continue;
    const slug = resolveEditorialSlug(entry.id);
    const hasNativeCounterpart =
      nativeSlugs.has(slug) ||
      Boolean(entry.data.translationKey && nativeTranslationKeys.has(entry.data.translationKey));
    if (hasNativeCounterpart) continue;

    const originalHref = getEditorialPath(section, entry.data.locale, slug);
    routes.push({
      slug,
      entry,
      isCrossLocaleFallback: true,
      contentLocale: entry.data.locale,
      originalHref,
      switchContext: {
        section,
        alternatePaths: { [entry.data.locale]: originalHref },
        hasTargetTranslation: false,
      },
    });
  }

  return routes;
}

export function resolveEditorialListHref<
  T extends EditorialEntryBase<{
    locale: Locale;
    publishedAt: string;
    draft?: boolean;
    translationKey?: string;
  }>,
>(section: EditorialSection, pageLocale: Locale, entry: T, allEntries: readonly T[]): string {
  const slug = resolveEditorialSlug(entry.id);
  if (entry.data.locale === pageLocale) {
    return getEditorialPath(section, pageLocale, slug);
  }
  const hasCounterpartInPageLocale = allEntries.some(
    (candidate) =>
      isPublishedEntry(candidate) &&
      candidate.data.locale === pageLocale &&
      (resolveEditorialSlug(candidate.id) === slug ||
        Boolean(
          entry.data.translationKey && candidate.data.translationKey === entry.data.translationKey,
        )),
  );
  if (hasCounterpartInPageLocale) {
    return getEditorialPath(section, entry.data.locale, slug);
  }
  return getEditorialPath(section, pageLocale, slug);
}

export function getWeeklyVerdictLabel(
  t: TranslateFn<LocaleResourceTree>,
  verdict: WeeklyVerdict,
): string {
  switch (verdict) {
    case "recommended":
      return t("editorial.weekly.verdicts.recommended");
    case "worth-trying":
      return t("editorial.weekly.verdicts.worthTrying");
    case "watch":
      return t("editorial.weekly.verdicts.watch");
  }
}

export function getWeeklyPricingLabel(
  t: TranslateFn<LocaleResourceTree>,
  pricing: WeeklyPricing,
): string {
  switch (pricing) {
    case "free":
      return t("editorial.weekly.pricing.free");
    case "open-source":
      return t("editorial.weekly.pricing.openSource");
    case "freemium":
      return t("editorial.weekly.pricing.freemium");
    case "paid":
      return t("editorial.weekly.pricing.paid");
  }
}

export function getEditorialLocaleLabel(
  t: TranslateFn<LocaleResourceTree>,
  entryLocale: Locale,
): string {
  switch (entryLocale) {
    case "en":
      return t("editorial.localeBadge.en");
    case "zh":
      return t("editorial.localeBadge.zh");
  }
}

function stripInvalidXmlControlChars(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      out += value[i];
    }
  }
  return out;
}

export function escapeXml(value: string): string {
  return stripInvalidXmlControlChars(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface RssFeedItem {
  title: string;
  link: string;
  guid?: string;
  description: string;
  publishedAt: string;
  categories?: string[];
}

export interface RssFeedOptions {
  title: string;
  description: string;
  siteUrl: string;
  feedPath: string;
  linkPath?: string;
  language: string;
  items: readonly RssFeedItem[];
}

export function normalizeSiteOrigin(siteUrl: string): string {
  return siteUrl.replace(/\/+$/, "");
}

export function toRfc2822Date(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(0).toUTCString();
  }
  return parsed.toUTCString();
}

export function buildRssFeedXml(options: RssFeedOptions): string {
  const origin = normalizeSiteOrigin(options.siteUrl);
  const feedUrl = `${origin}${options.feedPath.startsWith("/") ? options.feedPath : `/${options.feedPath}`}`;
  const channelPath = options.linkPath ?? "/";
  const channelLink = `${origin}${channelPath.startsWith("/") ? channelPath : `/${channelPath}`}`;

  const lastBuildLine =
    options.items.length > 0
      ? `    <lastBuildDate>${escapeXml(toRfc2822Date(options.items[0].publishedAt))}</lastBuildDate>\n`
      : "";

  const itemsXml = options.items
    .map((item) => {
      const fullLink = /^https?:\/\//i.test(item.link)
        ? item.link
        : `${origin}${item.link.startsWith("/") ? item.link : `/${item.link}`}`;
      const guid = item.guid
        ? /^https?:\/\//i.test(item.guid)
          ? item.guid
          : `${origin}${item.guid.startsWith("/") ? item.guid : `/${item.guid}`}`
        : fullLink;
      const categoriesXml = (item.categories ?? [])
        .map((cat) => `      <category>${escapeXml(cat)}</category>`)
        .join("\n");

      return [
        "    <item>",
        `      <title>${escapeXml(item.title)}</title>`,
        `      <link>${escapeXml(fullLink)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(guid)}</guid>`,
        `      <pubDate>${escapeXml(toRfc2822Date(item.publishedAt))}</pubDate>`,
        `      <description>${escapeXml(item.description)}</description>`,
        categoriesXml,
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const bodyItems = itemsXml ? `${itemsXml}\n` : "";

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(options.title)}</title>`,
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <description>${escapeXml(options.description)}</description>`,
    `    <language>${escapeXml(options.language)}</language>`,
    `${lastBuildLine}    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    `${bodyItems}  </channel>`,
    "</rss>",
    "",
  ].join("\n");
}

export interface CollectRssItemsOptions {
  weeklyEntries: readonly WeeklyEntryLike[];
  essayEntries: readonly EssayEntryLike[];
  locale?: Locale;
  sections?: readonly EditorialSection[];
}

export function collectRssFeedItems(options: CollectRssItemsOptions): RssFeedItem[] {
  const { weeklyEntries, essayEntries, locale, sections = ["weekly", "essays"] } = options;

  const combined: Array<{
    section: EditorialSection;
    title: string;
    link: string;
    description: string;
    publishedAt: string;
    issueNumber?: number;
    slug: string;
    categories: string[];
  }> = [];

  if (sections.includes("weekly")) {
    for (const entry of filterPublishedEntries(weeklyEntries, { locale })) {
      const slug = resolveEditorialSlug(entry.id);
      const issueLabel = formatIssueNumber(entry.data.issueNumber);
      const itemTitle = entry.data.title.includes(issueLabel)
        ? entry.data.title
        : `Weekly ${issueLabel} — ${entry.data.title}`;

      combined.push({
        section: "weekly",
        title: itemTitle,
        link: getEditorialPath("weekly", entry.data.locale, slug),
        description: entry.data.description,
        publishedAt: entry.data.publishedAt,
        issueNumber: entry.data.issueNumber,
        slug,
        categories: ["weekly", entry.data.locale, ...entry.data.tags],
      });
    }
  }

  if (sections.includes("essays")) {
    for (const entry of filterPublishedEntries(essayEntries, { locale })) {
      const slug = resolveEditorialSlug(entry.id);
      combined.push({
        section: "essays",
        title: entry.data.title,
        link: getEditorialPath("essays", entry.data.locale, slug),
        description: entry.data.description,
        publishedAt: entry.data.publishedAt,
        slug,
        categories: ["essays", entry.data.locale, ...entry.data.tags],
      });
    }
  }

  combined.sort((a, b) => {
    const timeDiff = Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    if ((a.issueNumber ?? 0) !== (b.issueNumber ?? 0)) {
      return (b.issueNumber ?? 0) - (a.issueNumber ?? 0);
    }
    return a.link.localeCompare(b.link);
  });

  return combined.map((item) => ({
    title: item.title,
    link: item.link,
    guid: item.link,
    description: item.description,
    publishedAt: item.publishedAt,
    categories: item.categories,
  }));
}

export function createRssResponse(xml: string): Response {
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}

export type RssRouteId = "site" | "en" | "zh" | "weekly" | "zh-weekly";

export interface BuildRssRouteOptions {
  route: RssRouteId;
  siteUrl?: string;
  weeklyEntries: readonly WeeklyEntryLike[];
  essayEntries: readonly EssayEntryLike[];
}

export function buildRssFeedForRoute(options: BuildRssRouteOptions): string {
  const { route, siteUrl = "https://jsonlee12138.com", weeklyEntries, essayEntries } = options;

  switch (route) {
    case "site": {
      const t = createTranslator("en");
      return buildRssFeedXml({
        title: t("editorial.rss.siteFeedTitle"),
        description: t("editorial.rss.siteFeedDescription"),
        siteUrl,
        feedPath: "/rss.xml",
        linkPath: "/",
        language: "en",
        items: collectRssFeedItems({ weeklyEntries, essayEntries }),
      });
    }
    case "en": {
      const t = createTranslator("en");
      return buildRssFeedXml({
        title: t("editorial.rss.enFeedTitle"),
        description: t("editorial.rss.enFeedDescription"),
        siteUrl,
        feedPath: "/en/rss.xml",
        linkPath: "/",
        language: "en",
        items: collectRssFeedItems({ weeklyEntries, essayEntries, locale: "en" }),
      });
    }
    case "zh": {
      const t = createTranslator("zh");
      return buildRssFeedXml({
        title: t("editorial.rss.siteFeedTitle"),
        description: t("editorial.rss.siteFeedDescription"),
        siteUrl,
        feedPath: "/zh/rss.xml",
        linkPath: "/zh",
        language: "zh-CN",
        items: collectRssFeedItems({ weeklyEntries, essayEntries, locale: "zh" }),
      });
    }
    case "weekly": {
      const t = createTranslator("en");
      return buildRssFeedXml({
        title: t("editorial.rss.weeklyFeedTitle"),
        description: t("editorial.rss.weeklyFeedDescription"),
        siteUrl,
        feedPath: "/weekly/rss.xml",
        linkPath: "/weekly",
        language: "en",
        items: collectRssFeedItems({ weeklyEntries, essayEntries, sections: ["weekly"] }),
      });
    }
    case "zh-weekly": {
      const t = createTranslator("zh");
      return buildRssFeedXml({
        title: t("editorial.rss.weeklyFeedTitle"),
        description: t("editorial.rss.weeklyFeedDescription"),
        siteUrl,
        feedPath: "/zh/weekly/rss.xml",
        linkPath: "/zh/weekly",
        language: "zh-CN",
        items: collectRssFeedItems({
          weeklyEntries,
          essayEntries,
          locale: "zh",
          sections: ["weekly"],
        }),
      });
    }
  }
}

export interface WeeklyListItem {
  slug: string;
  href: string;
  issueLabel: string;
  title: string;
  description: string;
  publishedAt: string;
  locale: Locale;
  localeBadge: string;
  tags: string[];
  picksCount: number;
  isNativeLocale: boolean;
}

export function prepareWeeklyListItems<T extends WeeklyEntryLike>(
  entries: readonly T[],
  pageLocale: Locale,
  t: TranslateFn<LocaleResourceTree>,
): WeeklyListItem[] {
  return filterPublishedEntries(entries).map((entry) => {
    const slug = resolveEditorialSlug(entry.id);
    return {
      slug,
      href: resolveEditorialListHref("weekly", pageLocale, entry, entries),
      issueLabel: formatIssueNumber(entry.data.issueNumber),
      title: entry.data.title,
      description: entry.data.description,
      publishedAt: entry.data.publishedAt,
      locale: entry.data.locale,
      localeBadge: getEditorialLocaleLabel(t, entry.data.locale),
      tags: entry.data.tags,
      picksCount: entry.data.picks?.length ?? 0,
      isNativeLocale: entry.data.locale === pageLocale,
    };
  });
}

export interface EssayListItem {
  slug: string;
  href: string;
  title: string;
  description: string;
  publishedAt: string;
  locale: Locale;
  localeBadge: string;
  series?: string;
  tags: string[];
  readingTimeMinutes: number;
  isNativeLocale: boolean;
}

export function prepareEssayListItems<T extends EssayEntryLike>(
  entries: readonly T[],
  pageLocale: Locale,
  t: TranslateFn<LocaleResourceTree>,
): EssayListItem[] {
  return filterPublishedEntries(entries).map((entry) => {
    const slug = resolveEditorialSlug(entry.id);
    return {
      slug,
      href: resolveEditorialListHref("essays", pageLocale, entry, entries),
      title: entry.data.title,
      description: entry.data.description,
      publishedAt: entry.data.publishedAt,
      locale: entry.data.locale,
      localeBadge: getEditorialLocaleLabel(t, entry.data.locale),
      series: entry.data.series,
      tags: entry.data.tags,
      readingTimeMinutes: estimateReadingTimeMinutes(
        entry.body ?? "",
        entry.data.readingTimeOverride,
      ),
      isNativeLocale: entry.data.locale === pageLocale,
    };
  });
}
