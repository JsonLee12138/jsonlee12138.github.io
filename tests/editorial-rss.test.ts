import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import enEditorial from "../src/locales/en/editorial.json";
import enHome from "../src/locales/en/home.json";
import zhEditorial from "../src/locales/zh/editorial.json";
import zhHome from "../src/locales/zh/home.json";
import { deriveCounterpartPath, ensureTranslationKey } from "../scripts/translate-content.mjs";
import {
  buildEditorialDetailRoutes,
  buildRssFeedForRoute,
  buildRssFeedXml,
  collectRssFeedItems,
  createRssResponse,
  essayFrontmatterSchema,
  escapeXml,
  estimateReadingTimeMinutes,
  filterPublishedEntries,
  formatIssueNumber,
  resolveEditorialListHref,
  resolveEditorialSlug,
  weeklyFrontmatterSchema,
  type EssayEntryLike,
  type WeeklyEntryLike,
} from "../src/lib/editorial";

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

function parseEditorialFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Missing YAML frontmatter block");
  }

  const lines = match[1].split(/\r?\n/);
  const data: Record<string, unknown> = {};
  let currentKey: string | null = null;
  let currentItem: Record<string, unknown> | null = null;

  for (const line of lines) {
    if (!line.trim()) continue;

    const topMatch = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (topMatch) {
      currentItem = null;
      const [, key, rest] = topMatch;
      if (rest.trim() === "") {
        currentKey = key;
        data[key] = [];
      } else {
        currentKey = null;
        data[key] = parseScalar(rest);
      }
      continue;
    }

    if (!currentKey) continue;

    const listObjectStart = line.match(/^\s{2}-\s+([a-zA-Z0-9_]+):\s*(.*)$/);
    if (listObjectStart) {
      currentItem = {
        [listObjectStart[1]]: parseScalar(listObjectStart[2]),
      };
      (data[currentKey] as unknown[]).push(currentItem);
      continue;
    }

    const listObjectProp = line.match(/^\s{4}([a-zA-Z0-9_]+):\s*(.*)$/);
    if (listObjectProp && currentItem) {
      currentItem[listObjectProp[1]] = parseScalar(listObjectProp[2]);
      continue;
    }

    const listScalar = line.match(/^\s{2}-\s+(.*)$/);
    if (listScalar) {
      currentItem = null;
      (data[currentKey] as unknown[]).push(parseScalar(listScalar[1]));
    }
  }

  return { data, body: match[2] };
}

function loadWeeklyFixtures(): WeeklyEntryLike[] {
  const dir = resolve(root, "src/content/weekly");
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((file) => file.endsWith(".mdx"))
    .sort()
    .map((file) => {
      const raw = readFileSync(resolve(dir, file), "utf8");
      const { data, body } = parseEditorialFrontmatter(raw);
      return {
        id: resolveEditorialSlug(file),
        body,
        data: weeklyFrontmatterSchema.parse(data),
      };
    });
}

function loadEssayFixtures(): EssayEntryLike[] {
  const dir = resolve(root, "src/content/essays");
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((file) => file.endsWith(".mdx"))
    .sort()
    .map((file) => {
      const raw = readFileSync(resolve(dir, file), "utf8");
      const { data, body } = parseEditorialFrontmatter(raw);
      return {
        id: resolveEditorialSlug(file),
        body,
        data: essayFrontmatterSchema.parse(data),
      };
    });
}

describe("editorial schemas, bilingual fallback, reading time, and 5-route RSS", () => {
  it("keeps en and zh keys in parity for editorial and home namespaces", () => {
    expect(collectLeafKeys(enEditorial)).toEqual(collectLeafKeys(zhEditorial));
    expect(collectLeafKeys(enHome)).toEqual(collectLeafKeys(zhHome));
  });

  it("validates weeklyFrontmatterSchema and rejects invalid URLs, verdicts, or dates", () => {
    const valid = {
      issueNumber: 1,
      title: "Everyday AI #01",
      description: "Practical local-first tools.",
      locale: "en",
      publishedAt: "2026-12-01",
      tags: ["everyday-ai"],
      picks: [
        {
          name: "Ruum",
          url: "https://ruum.jsonlee12138.com/",
          verdict: "recommended",
          oneLiner: "Fast Treemap disk analyzer.",
          pricing: "open-source",
        },
      ],
    };

    expect(weeklyFrontmatterSchema.safeParse(valid).success).toBe(true);
    expect(
      weeklyFrontmatterSchema.safeParse({
        ...valid,
        issueNumber: 0,
      }).success,
    ).toBe(false);
    expect(
      weeklyFrontmatterSchema.safeParse({
        ...valid,
        publishedAt: "not-a-date",
      }).success,
    ).toBe(false);
    expect(
      weeklyFrontmatterSchema.safeParse({
        ...valid,
        picks: [{ ...valid.picks[0], url: "javascript:alert(1)" }],
      }).success,
    ).toBe(false);
    expect(
      weeklyFrontmatterSchema.safeParse({
        ...valid,
        picks: [{ ...valid.picks[0], verdict: "invalid-verdict" }],
      }).success,
    ).toBe(false);
  });

  it("validates essayFrontmatterSchema and rejects empty titles or invalid readingTimeOverride", () => {
    const valid = {
      title: "Quiet Everyday AI",
      description: "Why calm software lasts.",
      locale: "en",
      publishedAt: "2026-11-28",
      tags: ["philosophy"],
    };

    expect(essayFrontmatterSchema.safeParse(valid).success).toBe(true);
    expect(essayFrontmatterSchema.safeParse({ ...valid, title: "   " }).success).toBe(false);
    expect(essayFrontmatterSchema.safeParse({ ...valid, readingTimeOverride: -2 }).success).toBe(
      false,
    );
  });

  it("validates all repository weekly & essay MDX files and excludes drafts from published queries", () => {
    const weekly = loadWeeklyFixtures();
    const essays = loadEssayFixtures();

    expect(essays.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(["hello-jsonlee12138-zh", "hello-jsonlee12138"]),
    );

    const seenWeeklyIds = new Set<string>();
    const seenIssueLocale = new Set<string>();
    for (const entry of weekly) {
      expect(seenWeeklyIds.has(entry.id)).toBe(false);
      seenWeeklyIds.add(entry.id);
      const pairKey = `${entry.data.issueNumber}:${entry.data.locale}`;
      expect(seenIssueLocale.has(pairKey)).toBe(false);
      seenIssueLocale.add(pairKey);
    }

    const seenEssayIds = new Set<string>();
    for (const entry of essays) {
      expect(seenEssayIds.has(entry.id)).toBe(false);
      seenEssayIds.add(entry.id);
    }

    const syntheticWeekly: WeeklyEntryLike[] = [
      {
        id: "001-everyday-ai-tools",
        data: {
          issueNumber: 1,
          title: "Everyday AI #01",
          description: "Practical tools.",
          locale: "en",
          translationKey: "weekly-001",
          publishedAt: "2026-12-01",
          tags: ["everyday-ai"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "001-everyday-ai-tools-zh",
        data: {
          issueNumber: 1,
          title: "日常 AI 好物 #01",
          description: "实用工具。",
          locale: "zh",
          translationKey: "weekly-001",
          publishedAt: "2026-12-01",
          tags: ["everyday-ai"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "002-calm-local-workflows",
        data: {
          issueNumber: 2,
          title: "本地工作流 #02",
          description: "中文专栏。",
          locale: "zh",
          publishedAt: "2026-12-02",
          tags: ["workflow"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "003-draft-upcoming-picks",
        data: {
          issueNumber: 3,
          title: "DRAFT-SECRET Weekly #03",
          description: "Secret draft",
          locale: "en",
          publishedAt: "2026-12-03",
          tags: [],
          picks: [],
          draft: true,
        },
      },
    ];
    const syntheticEssays: EssayEntryLike[] = [
      ...essays,
      {
        id: "draft-architecture-notes",
        body: "Draft note",
        data: {
          title: "DRAFT-SECRET Notes",
          description: "Hidden",
          locale: "en",
          publishedAt: "2026-12-03",
          tags: [],
          draft: true,
        },
      },
    ];

    const publishedWeekly = filterPublishedEntries(syntheticWeekly);
    const publishedEssays = filterPublishedEntries(syntheticEssays);

    expect(publishedWeekly.every((entry) => entry.data.draft !== true)).toBe(true);
    expect(publishedEssays.every((entry) => entry.data.draft !== true)).toBe(true);
    expect(publishedWeekly.some((entry) => entry.data.title.includes("DRAFT-SECRET"))).toBe(false);
    expect(publishedEssays.some((entry) => entry.data.title.includes("DRAFT-SECRET"))).toBe(false);

    expect(formatIssueNumber(1)).toBe("#01");
    expect(formatIssueNumber(12)).toBe("#12");
  });

  it("resolves paired bilingual articles and monolingual fallback detail routes without 404s", () => {
    const weekly: WeeklyEntryLike[] = [
      {
        id: "001-everyday-ai-tools",
        data: {
          issueNumber: 1,
          title: "Everyday AI #01",
          description: "Practical tools.",
          locale: "en",
          translationKey: "weekly-001",
          publishedAt: "2026-12-01",
          tags: ["everyday-ai"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "001-everyday-ai-tools-zh",
        data: {
          issueNumber: 1,
          title: "日常 AI 好物 #01",
          description: "实用工具。",
          locale: "zh",
          translationKey: "weekly-001",
          publishedAt: "2026-12-01",
          tags: ["everyday-ai"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "002-calm-local-workflows",
        data: {
          issueNumber: 2,
          title: "本地工作流 #02",
          description: "中文专栏。",
          locale: "zh",
          publishedAt: "2026-12-02",
          tags: ["workflow"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "003-draft-upcoming-picks",
        data: {
          issueNumber: 3,
          title: "DRAFT-SECRET Weekly #03",
          description: "Secret draft",
          locale: "en",
          publishedAt: "2026-12-03",
          tags: [],
          picks: [],
          draft: true,
        },
      },
    ];
    const enRoutes = buildEditorialDetailRoutes("weekly", "en", weekly);
    const zhRoutes = buildEditorialDetailRoutes("weekly", "zh", weekly);

    // Paired Weekly #01 links directly across locales
    const en001 = enRoutes.find((r) => r.slug === "001-everyday-ai-tools");
    expect(en001?.isCrossLocaleFallback).toBe(false);
    expect(en001?.switchContext).toEqual({
      section: "weekly",
      alternatePaths: {
        en: "/weekly/001-everyday-ai-tools",
        zh: "/zh/weekly/001-everyday-ai-tools-zh",
      },
      hasTargetTranslation: true,
    });

    // Monolingual Chinese Weekly #02 is accessible on /zh/weekly/... (degrades EN switch to /weekly)
    // and as a cross-locale fallback view on /weekly/... (shows original language notice -> /zh/weekly/...)
    const zh002 = zhRoutes.find((r) => r.slug === "002-calm-local-workflows");
    expect(zh002?.isCrossLocaleFallback).toBe(false);
    expect(zh002?.switchContext.hasTargetTranslation).toBe(false);
    expect(zh002?.switchContext.alternatePaths).toEqual({
      zh: "/zh/weekly/002-calm-local-workflows",
    });

    const en002Fallback = enRoutes.find((r) => r.slug === "002-calm-local-workflows");
    expect(en002Fallback?.isCrossLocaleFallback).toBe(true);
    expect(en002Fallback?.contentLocale).toBe("zh");
    expect(en002Fallback?.originalHref).toBe("/zh/weekly/002-calm-local-workflows");

    // Draft Weekly #03 must not generate routes in either locale
    expect(enRoutes.some((r) => r.slug === "003-draft-upcoming-picks")).toBe(false);
    expect(zhRoutes.some((r) => r.slug === "003-draft-upcoming-picks")).toBe(false);

    // Real repository bilingual intro essay pair resolves cleanly in both locales
    const repoEssays = loadEssayFixtures();
    const enEssayRoutes = buildEditorialDetailRoutes("essays", "en", repoEssays);
    const zhEssayRoutes = buildEditorialDetailRoutes("essays", "zh", repoEssays);
    expect(enEssayRoutes.find((r) => r.slug === "hello-jsonlee12138")?.switchContext).toEqual({
      section: "essays",
      alternatePaths: {
        en: "/essays/hello-jsonlee12138",
        zh: "/zh/essays/hello-jsonlee12138-zh",
      },
      hasTargetTranslation: true,
    });
    expect(zhEssayRoutes.find((r) => r.slug === "hello-jsonlee12138-zh")?.switchContext).toEqual({
      section: "essays",
      alternatePaths: {
        en: "/essays/hello-jsonlee12138",
        zh: "/zh/essays/hello-jsonlee12138-zh",
      },
      hasTargetTranslation: true,
    });
  });

  it("estimates reading time for English, Chinese, and overrides accurately", () => {
    const english400Words = Array.from({ length: 400 }, () => "software").join(" ");
    expect(estimateReadingTimeMinutes(english400Words)).toBe(2);

    const chinese700Chars = "测试".repeat(350);
    expect(estimateReadingTimeMinutes(chinese700Chars)).toBe(2);

    expect(estimateReadingTimeMinutes("short", 7)).toBe(7);
    expect(estimateReadingTimeMinutes("")).toBe(1);
  });

  it("strictly escapes XML special characters and strips invalid control bytes", () => {
    const raw = `AT&T <script>alert("x" & 'y')</script>\u0007`;
    const escaped = escapeXml(raw);
    expect(escaped).toBe(
      "AT&amp;T &lt;script&gt;alert(&quot;x&quot; &amp; &apos;y&apos;)&lt;/script&gt;",
    );
    expect(escaped).not.toContain("<script>");
    expect(escaped).not.toContain("\u0007");
  });

  it("renders valid empty RSS 2.0 <channel> when no items match", () => {
    const emptyXml = buildRssFeedXml({
      title: "Empty & Test <Feed>",
      description: "No items yet",
      siteUrl: "https://jsonlee12138.com/",
      feedPath: "/zh/weekly/rss.xml",
      linkPath: "/zh/weekly",
      language: "zh-CN",
      items: [],
    });

    expect(emptyXml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(emptyXml).toContain('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">');
    expect(emptyXml).toContain("<title>Empty &amp; Test &lt;Feed&gt;</title>");
    expect(emptyXml).toContain("<channel>");
    expect(emptyXml).toContain("</channel>");
    expect(emptyXml).not.toContain("<item>");
  });

  it("builds all 5 RSS 2.0 routes with correct filtering, descending order, and zero draft leaks", async () => {
    const realWeekly = loadWeeklyFixtures();
    const realEssays = loadEssayFixtures();

    // Real repository feeds succeed cleanly even while weekly is empty
    const realSiteXml = buildRssFeedForRoute({
      route: "site",
      siteUrl: "https://jsonlee12138.com",
      weeklyEntries: realWeekly,
      essayEntries: realEssays,
    });
    expect(realSiteXml).toContain("/essays/hello-jsonlee12138");

    const weekly: WeeklyEntryLike[] = [
      {
        id: "001-everyday-ai-tools",
        data: {
          issueNumber: 1,
          title: "Everyday AI #01",
          description: "Practical tools.",
          locale: "en",
          translationKey: "weekly-001",
          publishedAt: "2026-12-01",
          tags: ["everyday-ai"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "001-everyday-ai-tools-zh",
        data: {
          issueNumber: 1,
          title: "日常 AI 好物 #01",
          description: "实用工具。",
          locale: "zh",
          translationKey: "weekly-001",
          publishedAt: "2026-12-01",
          tags: ["everyday-ai"],
          picks: [],
          draft: false,
        },
      },
      {
        id: "003-draft-upcoming-picks",
        data: {
          issueNumber: 3,
          title: "DRAFT-SECRET Weekly #03",
          description: "Secret draft",
          locale: "en",
          publishedAt: "2026-12-03",
          tags: [],
          picks: [],
          draft: true,
        },
      },
    ];
    const essays: EssayEntryLike[] = [
      ...realEssays,
      {
        id: "draft-architecture-notes",
        body: "Draft note",
        data: {
          title: "DRAFT-SECRET Notes",
          description: "Hidden",
          locale: "en",
          publishedAt: "2026-12-03",
          tags: [],
          draft: true,
        },
      },
    ];

    const siteItems = collectRssFeedItems({ weeklyEntries: weekly, essayEntries: essays });
    const timestamps = siteItems.map((i) => Date.parse(i.publishedAt));
    expect(timestamps).toEqual([...timestamps].sort((a, b) => b - a));

    const routes = [
      { id: "site", expectedUrl: "/rss.xml", expectEn: true, expectZh: true, expectEssay: true },
      { id: "en", expectedUrl: "/en/rss.xml", expectEn: true, expectZh: false, expectEssay: true },
      { id: "zh", expectedUrl: "/zh/rss.xml", expectEn: false, expectZh: true, expectEssay: true },
      {
        id: "weekly",
        expectedUrl: "/weekly/rss.xml",
        expectEn: true,
        expectZh: true,
        expectEssay: false,
      },
      {
        id: "zh-weekly",
        expectedUrl: "/zh/weekly/rss.xml",
        expectEn: false,
        expectZh: true,
        expectEssay: false,
      },
    ] as const;

    for (const route of routes) {
      const xml = buildRssFeedForRoute({
        route: route.id,
        siteUrl: "https://jsonlee12138.com",
        weeklyEntries: weekly,
        essayEntries: essays,
      });

      const res = createRssResponse(xml);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/xml; charset=utf-8");

      const body = await res.text();
      expect(body).toContain(`https://jsonlee12138.com${route.expectedUrl}`);
      expect(body).not.toContain("DRAFT-SECRET");
      expect(body).not.toContain("003-draft-upcoming-picks");
      expect(body).not.toContain("draft-architecture-notes");

      expect(body.includes("/weekly/001-everyday-ai-tools<")).toBe(route.expectEn);
      expect(body.includes("/zh/weekly/001-everyday-ai-tools-zh<")).toBe(route.expectZh);
      expect(body.includes("/essays/")).toBe(
        route.expectEssay && (route.expectEn || route.expectZh),
      );
    }
  });

  it("rejects impossible calendar dates such as 2026-02-31", () => {
    expect(
      essayFrontmatterSchema.safeParse({
        title: "Calendar test",
        description: "Check leap/month bounds.",
        locale: "en",
        publishedAt: "2026-02-31",
        tags: [],
      }).success,
    ).toBe(false);
    expect(
      essayFrontmatterSchema.safeParse({
        title: "Calendar test",
        description: "Check valid timestamp.",
        locale: "en",
        publishedAt: "2026-02-28T10:30:00+08:00",
        tags: [],
      }).success,
    ).toBe(true);
  });

  it("resolves list item hrefs across paired translationKey, same-slug collisions, and monolingual fallbacks", () => {
    const entries: EssayEntryLike[] = [
      {
        id: "paired-en",
        data: {
          title: "Paired EN",
          description: "EN",
          locale: "en",
          translationKey: "pair-1",
          publishedAt: "2026-12-01",
          draft: false,
          tags: [],
        },
      },
      {
        id: "paired-zh",
        data: {
          title: "Paired ZH",
          description: "ZH",
          locale: "zh",
          translationKey: "pair-1",
          publishedAt: "2026-12-01",
          draft: false,
          tags: [],
        },
      },
      {
        id: "en/shared-slug",
        data: {
          title: "Same Slug EN",
          description: "EN",
          locale: "en",
          publishedAt: "2026-12-02",
          draft: false,
          tags: [],
        },
      },
      {
        id: "zh/shared-slug",
        data: {
          title: "Same Slug ZH",
          description: "ZH",
          locale: "zh",
          publishedAt: "2026-12-02",
          draft: false,
          tags: [],
        },
      },
      {
        id: "zh-only-note",
        data: {
          title: "ZH Only",
          description: "ZH",
          locale: "zh",
          publishedAt: "2026-12-03",
          draft: false,
          tags: [],
        },
      },
    ];

    // 1. Paired via translationKey: on /essays?lang=all, the ZH card links to its native /zh/essays/paired-zh
    expect(resolveEditorialListHref("essays", "en", entries[1], entries)).toBe(
      "/zh/essays/paired-zh",
    );
    // 2. Same slug collision without translationKey: on /essays?lang=all, zh/shared-slug stays /zh/essays/shared-slug
    expect(resolveEditorialListHref("essays", "en", entries[3], entries)).toBe(
      "/zh/essays/shared-slug",
    );
    // 3. Monolingual entry with no counterpart in pageLocale: links to cross-locale fallback /essays/zh-only-note
    expect(resolveEditorialListHref("essays", "en", entries[4], entries)).toBe(
      "/essays/zh-only-note",
    );
    // 4. Native locale entry links directly to pageLocale path
    expect(resolveEditorialListHref("essays", "zh", entries[4], entries)).toBe(
      "/zh/essays/zh-only-note",
    );
  });

  it("keeps public/_redirects exact so /en/rss.xml is never hijacked", () => {
    const redirectsPath = resolve(root, "public/_redirects");
    expect(existsSync(redirectsPath)).toBe(true);
    const redirects = readFileSync(redirectsPath, "utf8");
    expect(redirects).not.toContain("/en/*");
    expect(redirects).not.toContain("/en/rss.xml");
  });

  it("derives paired multilingual file paths and backfills translationKey cleanly", () => {
    expect(deriveCounterpartPath("/repo/src/content/weekly/001-picks-zh.mdx", "zh")).toBe(
      "/repo/src/content/weekly/001-picks.mdx",
    );
    expect(deriveCounterpartPath("/repo/src/content/essays/notes.mdx", "en")).toBe(
      "/repo/src/content/essays/notes-zh.mdx",
    );

    const single = '---\ntitle: "Demo"\nlocale: zh\n---\n\n正文。\n';
    const backfilled = ensureTranslationKey(single, "demo-note");
    expect(backfilled.changed).toBe(true);
    expect(backfilled.translationKey).toBe("demo-note");
    expect(backfilled.updatedMdx).toContain('translationKey: "demo-note"');
  });
});
