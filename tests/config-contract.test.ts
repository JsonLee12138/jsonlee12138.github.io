import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import cloudflareConfig from "../cloudflare.config";

const root = resolve(import.meta.dirname, "..");

describe("Phase 1 foundation contracts", () => {
  it("aligns cloudflare.config.ts with Phase 2 CursorRoom bindings and owner overrides", () => {
    const worker = cloudflareConfig.worker;
    expect(worker).toBeDefined();
    expect(worker?.name).toBe("jsonlee-blog");
    expect(worker?.entrypoint).toBe("./src/worker.ts");
    expect(worker?.compatibilityDate).toBe("2026-11-30");
    expect(worker?.assets?.notFoundHandling).toBe("404-page");
    expect(worker?.assets?.runWorkerFirst).toEqual(["/api/*", "/admin", "/admin/*"]);
    expect(worker?.domains).toEqual(["jsonlee12138.com"]);
    expect(worker?.triggers).toEqual([
      { type: "scheduled", schedule: "*/15 * * * *" },
      { type: "scheduled", schedule: "0 1 * * *" },
    ]);
    expect(worker?.exports?.CursorRoom).toEqual({
      type: "durable-object",
      storage: "sqlite",
    });
    expect(worker?.env?.ASSETS).toEqual({ type: "assets" });
    expect(worker?.env?.SITE_ORIGIN).toEqual({
      type: "text",
      value: "https://jsonlee12138.com",
    });
    expect(worker?.env?.MODERATION_PROVIDER).toEqual({
      type: "text",
      value: "workers_ai",
    });
    expect(worker?.env?.TURNSTILE_SITE_KEY).toMatchObject({
      type: "text",
      value: expect.stringMatching(/^0x4/),
    });
    expect(worker?.env?.DIGEST_CRON_ENABLED).toEqual({
      type: "text",
      value: "false",
    });
    expect(worker?.env?.DB).toEqual({
      type: "d1",
      name: "jsonlee-blog-db",
      id: "6747db42-673a-405b-affd-8b8c3c987303",
    });
    expect(worker?.env?.AI).toEqual({ type: "ai" });
    expect(worker?.env?.CURSOR_ROOM).toEqual({
      type: "durable-object",
      worker: "jsonlee-blog",
      exportName: "CursorRoom",
    });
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
