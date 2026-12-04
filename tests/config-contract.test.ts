import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");

function parseJsonc(raw: string): unknown {
  const withoutComments = raw.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutTrailingCommas = withoutComments.replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(withoutTrailingCommas);
}

describe("Phase 1 foundation contracts", () => {
  it("aligns wrangler.jsonc with Phase 2 CursorRoom bindings and owner overrides", () => {
    const raw = readFileSync(resolve(root, "wrangler.jsonc"), "utf8");
    const parsed = parseJsonc(raw) as {
      main: string;
      assets?: { run_worker_first?: string[] };
      vars?: Record<string, string>;
      d1_databases?: unknown;
      durable_objects?: { bindings?: Array<{ name: string; class_name: string }> };
      migrations?: Array<{ tag: string; new_sqlite_classes?: string[] }>;
    };

    expect(parsed.main).toBe("./src/worker.ts");
    expect(parsed.assets?.run_worker_first).toEqual(["/api/*", "/admin", "/admin/*"]);
    expect(parsed.vars?.SITE_ORIGIN).toBe("https://jsonlee12138.com");
    expect(parsed.vars?.MODERATION_PROVIDER).toBe("openai_compatible");
    expect(parsed.vars?.DIGEST_CRON_ENABLED).toBe("false");
    expect(parsed.d1_databases).toBeUndefined();
    expect(parsed.durable_objects?.bindings).toEqual([
      { name: "CURSOR_ROOM", class_name: "CursorRoom" },
    ]);
    expect(parsed.migrations).toEqual([{ tag: "v1", new_sqlite_classes: ["CursorRoom"] }]);
  });

  it("keeps exact public/_redirects rules without /en/* wildcard", () => {
    const redirects = readFileSync(resolve(root, "public/_redirects"), "utf8");
    expect(redirects).toContain("/en / 301");
    expect(redirects).toContain("/blog/* /essays 301");
    expect(redirects).not.toContain("/en/*");
  });

  it("preserves authoritative docs and LICENSE and gates X18nDevtools to dev", () => {
    expect(readFileSync(resolve(root, "docs/PRD.md"), "utf8").length).toBeGreaterThan(100);
    expect(readFileSync(resolve(root, "docs/ARCHITECTURE.md"), "utf8").length).toBeGreaterThan(100);
    expect(readFileSync(resolve(root, "LICENSE"), "utf8")).toContain("MIT License");

    const astroConfig = readFileSync(resolve(root, "astro.config.mjs"), "utf8");
    expect(astroConfig).toContain('output: "static"');
    expect(astroConfig).toContain("session: false");
    expect(astroConfig).toContain('import { X18nDevtools } from "@x18n/devtools/vite"');
    expect(astroConfig).toContain('process.argv.includes("dev")');
  });
});
