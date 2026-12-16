import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");

function stripJsoncComments(raw: string): string {
  let out = "";
  let inString = false;
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inString) {
      out += ch;
      if (ch === "\\" && i + 1 < raw.length) {
        out += raw[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < raw.length && raw[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function parseJsonc(raw: string): unknown {
  const withoutComments = stripJsoncComments(raw);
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
      triggers?: { crons?: string[] };
      d1_databases?: Array<{ binding: string; database_name: string; database_id: string }>;
      ai?: { binding: string };
      routes?: Array<{ pattern: string; custom_domain?: boolean }>;
      durable_objects?: { bindings?: Array<{ name: string; class_name: string }> };
      migrations?: Array<{ tag: string; new_sqlite_classes?: string[] }>;
    };

    expect(parsed.main).toBe("./src/worker.ts");
    expect(parsed.assets?.run_worker_first).toEqual(["/api/*", "/admin", "/admin/*"]);
    expect(parsed.vars?.SITE_ORIGIN).toBe("https://jsonlee12138.com");
    expect(parsed.vars?.MODERATION_PROVIDER).toBe("workers_ai");
    expect(parsed.vars?.TURNSTILE_SITE_KEY).toMatch(/^0x4/);
    expect(parsed.vars?.DIGEST_CRON_ENABLED).toBe("false");
    expect(parsed.triggers?.crons).toEqual(["*/15 * * * *", "0 1 * * *"]);
    expect(parsed.routes).toEqual([{ pattern: "jsonlee12138.com", custom_domain: true }]);
    expect(parsed.d1_databases).toEqual([
      {
        binding: "DB",
        database_name: "jsonlee-blog-db",
        database_id: "6747db42-673a-405b-affd-8b8c3c987303",
      },
    ]);
    expect(parsed.ai).toEqual({ binding: "AI" });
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
