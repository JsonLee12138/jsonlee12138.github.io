#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

function parseArgs(argv) {
  const [kindRaw, slugRaw, ...rest] = argv;
  const kind = kindRaw === "weekly" || kindRaw === "essay" ? kindRaw : null;
  const opts = {
    kind,
    slug: slugRaw?.trim() || "",
    title: "",
    locale: "both",
    issue: 0,
    publish: false,
  };

  for (const arg of rest) {
    if (arg.startsWith("--title=")) opts.title = arg.slice(8).trim();
    else if (arg.startsWith("--locale=")) opts.locale = arg.slice(9).trim();
    else if (arg.startsWith("--issue=")) opts.issue = Number.parseInt(arg.slice(8), 10) || 0;
    else if (arg === "--publish") opts.publish = true;
  }
  return opts;
}

function nextIssueNumber(weeklyDir) {
  if (!existsSync(weeklyDir)) return 1;
  let maxIssue = 0;
  for (const file of readdirSync(weeklyDir)) {
    if (!file.endsWith(".mdx")) continue;
    const raw = readFileSync(resolve(weeklyDir, file), "utf8");
    const match = raw.match(/^issueNumber:\s*(\d+)/m);
    if (match) {
      maxIssue = Math.max(maxIssue, Number.parseInt(match[1], 10));
    }
  }
  return maxIssue + 1;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.kind || !opts.slug) {
  console.error(
    'Usage: node scripts/new-content.mjs <weekly|essay> <slug> [--title="..."] [--locale=en|zh|both] [--issue=N] [--publish]',
  );
  process.exit(1);
}

const safeSlug = opts.slug
  .toLowerCase()
  .replace(/[^a-z0-9-]+/g, "-")
  .replace(/^-+|-+$/g, "");
if (!safeSlug) {
  console.error("Invalid slug.");
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const root = resolve(import.meta.dirname, "..");
const targetDir = resolve(root, "src/content", opts.kind === "weekly" ? "weekly" : "essays");
mkdirSync(targetDir, { recursive: true });

const locales = opts.locale === "en" ? ["en"] : opts.locale === "zh" ? ["zh"] : ["en", "zh"];
const issueNum = opts.kind === "weekly" ? opts.issue || nextIssueNumber(targetDir) : 0;
const issuePad = String(issueNum).padStart(3, "0");
const translationKey =
  opts.kind === "weekly" ? `weekly-${issuePad}-${safeSlug}` : `essay-${safeSlug}`;

for (const locale of locales) {
  const filenameBase = opts.kind === "weekly" ? `${issuePad}-${safeSlug}` : safeSlug;
  const filename =
    locale === "zh" && locales.length > 1 ? `${filenameBase}-zh.mdx` : `${filenameBase}.mdx`;
  const filePath = resolve(targetDir, filename);
  if (existsSync(filePath)) {
    console.error(`File already exists: ${filePath}`);
    process.exit(1);
  }

  const title =
    opts.title ||
    (locale === "zh"
      ? opts.kind === "weekly"
        ? `第 ${issueNum} 期：${safeSlug}`
        : safeSlug
      : opts.kind === "weekly"
        ? `Issue #${issuePad}: ${safeSlug}`
        : safeSlug);

  const frontmatter =
    opts.kind === "weekly"
      ? `---
issueNumber: ${issueNum}
title: ${JSON.stringify(title)}
description: ${JSON.stringify(locale === "zh" ? "简短描述本期好物与实测亮点。" : "Concise summary of this issue's picks and findings.")}
locale: ${locale}
translationKey: ${JSON.stringify(translationKey)}
publishedAt: ${JSON.stringify(today)}
tags:
  - everyday-ai
picks:
  - name: "Example Tool"
    url: "https://example.com"
    verdict: recommended
    oneLiner: ${JSON.stringify(locale === "zh" ? "一句话总结实用价值。" : "One-line practical summary.")}
    pricing: free
draft: ${!opts.publish}
---

## ${locale === "zh" ? "本期观察" : "Field Notes"}

${locale === "zh" ? "在这里写下本周真实上手体验与取舍。" : "Write real hands-on impressions and trade-offs here."}
`
      : `---
title: ${JSON.stringify(title)}
description: ${JSON.stringify(locale === "zh" ? "一句话概述本文的核心思考。" : "One-line overview of this essay.")}
locale: ${locale}
translationKey: ${JSON.stringify(translationKey)}
publishedAt: ${JSON.stringify(today)}
tags:
  - engineering
draft: ${!opts.publish}
---

## ${locale === "zh" ? "正文" : "Notes"}

${locale === "zh" ? "在这里开始写作。" : "Start writing here."}
`;

  writeFileSync(filePath, frontmatter, "utf8");
  console.log(`Created ${filePath}`);
}
