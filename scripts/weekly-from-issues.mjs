#!/usr/bin/env node
/**
 * Generate a draft Everyday AI Weekly MDX issue from labeled GitHub Issues.
 * Usage:
 *   node scripts/weekly-from-issues.mjs [--repo=JsonLee12138/jsonlee12138.github.io] [--label=weekly-pick] [--issue=1]
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_REPO = "JsonLee12138/jsonlee12138.github.io";
const DEFAULT_LABEL = "weekly-pick";
const VALID_PRICINGS = new Set(["open-source", "free", "freemium", "paid"]);

function parseArgs(argv) {
  const opts = { repo: DEFAULT_REPO, label: DEFAULT_LABEL, issueNumber: 0 };
  for (const arg of argv) {
    if (arg.startsWith("--repo=")) opts.repo = arg.slice(7).trim();
    else if (arg.startsWith("--label=")) opts.label = arg.slice(8).trim();
    else if (arg.startsWith("--issue=")) opts.issueNumber = Number.parseInt(arg.slice(8), 10) || 0;
  }
  return opts;
}

function nextIssueNumber(weeklyDir) {
  if (!existsSync(weeklyDir)) return 1;
  let max = 0;
  for (const file of readdirSync(weeklyDir)) {
    if (!file.endsWith(".mdx")) continue;
    const raw = readFileSync(resolve(weeklyDir, file), "utf8");
    const match = raw.match(/^issueNumber:\s*(\d+)/m);
    if (match) max = Math.max(max, Number.parseInt(match[1], 10));
  }
  return max + 1;
}

async function fetchIssues(repo, label) {
  try {
    const out = execFileSync(
      "gh",
      [
        "issue",
        "list",
        "--repo",
        repo,
        "--label",
        label,
        "--state",
        "open",
        "--json",
        "number,title,url,body",
      ],
      { encoding: "utf8" },
    );
    return JSON.parse(out);
  } catch {
    const token = process.env.GITHUB_TOKEN?.trim();
    const res = await fetch(
      `https://api.github.com/repos/${repo}/issues?labels=${encodeURIComponent(label)}&state=open&per_page=20`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "User-Agent": "jsonlee-blog-weekly-importer",
        },
      },
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch GitHub issues (${res.status}).`);
    }
    const items = await res.json();
    return items.map((item) => ({
      number: item.number,
      title: item.title,
      url: item.html_url,
      body: item.body ?? "",
    }));
  }
}

function extractFirstUrl(text, fallbackUrl) {
  const match = String(text || "").match(/https?:\/\/[^\s)>"']+/);
  return match ? match[0] : fallbackUrl;
}

function parseIssueFormSections(body) {
  const sections = new Map();
  const normalized = String(body || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let currentKey = null;
  let buffer = [];

  const flush = () => {
    if (!currentKey) return;
    const value = buffer.join("\n").trim();
    if (value && value !== "_No response_") {
      sections.set(currentKey, value);
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^###\s+(.+?)\s*$/);
    if (headingMatch) {
      flush();
      currentKey = headingMatch[1];
    } else if (currentKey !== null) {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

function stripTitlePrefix(title) {
  return String(title || "")
    .replace(/^(?:\[[^\]]+\]|【[^】]+】)\s*/g, "")
    .trim();
}

function resolvePricing(raw) {
  const match = String(raw || "")
    .trim()
    .toLowerCase()
    .match(/^(open-source|free|freemium|paid)\b/);
  return match && VALID_PRICINGS.has(match[1]) ? match[1] : "free";
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const root = resolve(import.meta.dirname, "..");
  const weeklyDir = resolve(root, "src/content/weekly");
  mkdirSync(weeklyDir, { recursive: true });

  const issues = await fetchIssues(opts.repo, opts.label);
  if (!Array.isArray(issues) || issues.length === 0) {
    console.log(`No open issues labeled "${opts.label}" found in ${opts.repo}.`);
    return;
  }

  const issueNum = opts.issueNumber || nextIssueNumber(weeklyDir);
  const issuePad = String(issueNum).padStart(3, "0");
  const today = new Date().toISOString().slice(0, 10);
  const outPath = resolve(weeklyDir, `${issuePad}-community-picks-zh.mdx`);

  if (existsSync(outPath)) {
    console.error(`Draft already exists: ${outPath}`);
    process.exit(1);
  }

  const picksYaml = issues
    .map((issue) => {
      const sections = parseIssueFormSections(issue.body);
      const name =
        sections.get("项目名称 / Project Name") || stripTitlePrefix(issue.title) || issue.title;
      const toolUrl =
        extractFirstUrl(sections.get("项目地址 / Project URL"), "") ||
        extractFirstUrl(issue.body, issue.url);
      const oneLiner =
        sections.get("一句话介绍 / One-liner") ||
        `来自 GitHub Issue #${issue.number} 投稿推荐，待补充实测笔记。`;
      const pricing = resolvePricing(sections.get("收费模式 / Pricing"));
      return `  - name: ${JSON.stringify(name)}
    url: ${JSON.stringify(toolUrl)}
    verdict: recommended
    oneLiner: ${JSON.stringify(oneLiner)}
    pricing: ${pricing}`;
    })
    .join("\n");

  const bodySections = issues
    .map(
      (issue) =>
        `### ${issue.title}\n\n来源：[#${issue.number}](${issue.url})\n\n${(issue.body || "").trim()}\n`,
    )
    .join("\n---\n\n");

  const content = `---
issueNumber: ${issueNum}
title: ${JSON.stringify(`第 ${issueNum} 期：日常 AI 好物实测`)}
description: "从 GitHub Issues 投稿筛选整理而成的日常好用软件实测清单。"
locale: zh
translationKey: ${JSON.stringify(`weekly-${issuePad}-community-picks`)}
publishedAt: ${JSON.stringify(today)}
tags:
  - everyday-ai
picks:
${picksYaml}
draft: true
---

${bodySections}
`;

  writeFileSync(outPath, content, "utf8");
  console.log(`Generated draft from ${issues.length} issue(s): ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
