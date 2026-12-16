#!/usr/bin/env node
/**
 * Translate a Weekly or Essay MDX file into its paired language (`zh` <-> `en`),
 * ensuring a shared `translationKey` so Astro routing, hreflang, and EN/ZH switchers link directly.
 *
 * Supports:
 * - OpenAI-compatible API (`OPENAI_API_KEY`, optional `OPENAI_BASE_URL` / `OPENAI_MODEL`)
 * - Cloudflare Workers AI REST API (`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`)
 *
 * Usage:
 *   pnpm translate:content src/content/essays/my-note-zh.mdx [--dry-run] [--force]
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_WORKERS_AI_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

export function deriveCounterpartPath(sourcePath, sourceLocale) {
  const dir = dirname(sourcePath);
  const file = basename(sourcePath);
  if (!file.endsWith(".mdx")) {
    throw new Error(`Expected an .mdx file, got: ${sourcePath}`);
  }
  const stem = file.slice(0, -4);
  if (sourceLocale === "zh") {
    const enStem = stem.endsWith("-zh") ? stem.slice(0, -3) : `${stem}-en`;
    return resolve(dir, `${enStem}.mdx`);
  }
  const zhStem = stem.endsWith("-en") ? `${stem.slice(0, -3)}-zh` : `${stem}-zh`;
  return resolve(dir, `${zhStem}.mdx`);
}

export function ensureTranslationKey(rawMdx, fallbackKey) {
  const match = rawMdx.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid MDX frontmatter block.");
  }
  const frontmatter = match[1];
  const body = match[2];
  const existing = frontmatter.match(/^translationKey:\s*["']?([^\r\n"']+)["']?/m);
  if (existing && existing[1].trim()) {
    return { updatedMdx: rawMdx, translationKey: existing[1].trim(), changed: false };
  }

  const key = fallbackKey
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const updatedFrontmatter = /^locale:/m.test(frontmatter)
    ? frontmatter.replace(/^(locale:\s*[^\r\n]+)$/m, `$1\ntranslationKey: ${JSON.stringify(key)}`)
    : `${frontmatter}\ntranslationKey: ${JSON.stringify(key)}`;

  return {
    updatedMdx: `---\n${updatedFrontmatter}\n---\n${body}`,
    translationKey: key,
    changed: true,
  };
}

export function buildTranslationPrompt(rawMdx, targetLocale, targetTranslationKey) {
  const targetLangName = targetLocale === "zh" ? "Simplified Chinese (zh)" : "English (en)";
  return [
    `Translate this Astro MDX article into ${targetLangName}.`,
    "Rules:",
    `1. Keep exact YAML frontmatter structure. Update 'locale: ${targetLocale}' and 'translationKey: ${targetTranslationKey}'.`,
    "2. Preserve 'issueNumber', 'publishedAt', 'updatedAt', 'verdict', 'pricing', 'draft', tags, all URLs, code blocks, and proper product names (Ruum, Tuulik, Lernstoff, Jolio, JsonLee12138).",
    "3. Translate human-readable 'title', 'description', 'series', 'picks[].oneLiner', and the Markdown body naturally for human readers.",
    "4. Output ONLY the complete translated MDX file (starting with `---`), without wrapping in markdown code fences.",
    "",
    rawMdx,
  ].join("\n");
}

export function parseTranslatedMdx(rawOutput) {
  let trimmed = String(rawOutput || "").trim();
  if (trimmed.startsWith("```")) {
    trimmed = trimmed
      .replace(/^```[a-zA-Z]*\r?\n/, "")
      .replace(/\r?\n```$/, "")
      .trim();
  }
  if (!trimmed.startsWith("---")) {
    throw new Error("Model response did not start with valid MDX frontmatter (`---`).");
  }
  return `${trimmed}\n`;
}

async function translateViaProvider(prompt) {
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || DEFAULT_OPENAI_BASE_URL).replace(
      /\/+$/,
      "",
    );
    const model = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: "You are a precise bilingual technical editor." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI-compatible API error (${res.status}).`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content ?? "";
  }

  const cfToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (cfToken && cfAccount) {
    const model = process.env.CF_TRANSLATE_MODEL?.trim() || DEFAULT_WORKERS_AI_MODEL;
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/${model}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfToken}`,
        },
        body: JSON.stringify({
          messages: [
            { role: "system", content: "You are a precise bilingual technical editor." },
            { role: "user", content: prompt },
          ],
          max_tokens: 4096,
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`Cloudflare Workers AI error (${res.status}).`);
    }
    const data = await res.json();
    return data?.result?.response ?? "";
  }

  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const force = args.includes("--force");
  const inputPathArg = args.find((arg) => !arg.startsWith("--"));

  if (!inputPathArg) {
    console.error("Usage: pnpm translate:content <path/to/article.mdx> [--dry-run] [--force]");
    process.exit(1);
  }

  const sourcePath = resolve(process.cwd(), inputPathArg);
  if (!existsSync(sourcePath)) {
    console.error(`File not found: ${sourcePath}`);
    process.exit(1);
  }

  const rawSource = readFileSync(sourcePath, "utf8");
  const localeMatch = rawSource.match(/^locale:\s*["']?(en|zh)["']?/m);
  if (!localeMatch) {
    console.error("Source MDX must declare `locale: en` or `locale: zh`.");
    process.exit(1);
  }
  const sourceLocale = localeMatch[1];
  const targetLocale = sourceLocale === "zh" ? "en" : "zh";
  const stem = basename(sourcePath, ".mdx").replace(/-zh$|-en$/, "");
  const { updatedMdx, translationKey, changed } = ensureTranslationKey(rawSource, stem);
  const targetPath = deriveCounterpartPath(sourcePath, sourceLocale);

  if (existsSync(targetPath) && !force) {
    console.error(`Target already exists: ${targetPath} (pass --force to overwrite)`);
    process.exit(1);
  }

  if (changed && !dryRun) {
    writeFileSync(sourcePath, updatedMdx, "utf8");
    console.log(`Added translationKey "${translationKey}" to ${sourcePath}`);
  }

  const prompt = buildTranslationPrompt(updatedMdx, targetLocale, translationKey);
  if (dryRun) {
    console.log(`Source: ${sourcePath} (${sourceLocale})`);
    console.log(`Target: ${targetPath} (${targetLocale})`);
    console.log(`translationKey: ${translationKey}`);
    return;
  }

  const rawTranslated = await translateViaProvider(prompt);
  if (!rawTranslated) {
    console.log(
      [
        `Counterpart file needed: ${targetPath} (locale: ${targetLocale}, translationKey: ${translationKey})`,
        "Set OPENAI_API_KEY (or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID) to auto-translate via CLI,",
        "or create the paired file manually using the same translationKey.",
      ].join("\n"),
    );
    process.exit(1);
  }

  const translatedMdx = parseTranslatedMdx(rawTranslated);
  writeFileSync(targetPath, translatedMdx, "utf8");
  console.log(`Created paired ${targetLocale} edition: ${targetPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
