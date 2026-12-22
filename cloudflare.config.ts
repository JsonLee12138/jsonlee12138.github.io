import { bindings, defineConfig, exports, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "jsonlee-blog",
    entrypoint: "./src/worker.ts",
    compatibilityDate: "2026-11-30",
    assets: {
      notFoundHandling: "404-page",
      runWorkerFirst: ["/api/*", "/admin", "/admin/*"],
    },
    domains: ["jsonlee12138.com"],
    triggers: [
      triggers.scheduled({ schedule: "*/15 * * * *" }),
      triggers.scheduled({ schedule: "0 1 * * *" }),
    ],
    exports: {
      CursorRoom: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      ASSETS: bindings.assets(),
      SITE_ORIGIN: bindings.text("https://jsonlee12138.com"),
      MODERATION_PROVIDER: bindings.text("workers_ai"),
      TURNSTILE_SITE_KEY: bindings.text("0x4AAAAAAGqWjLjmWnb3_koJ"),
      DIGEST_CRON_ENABLED: bindings.text("false"),
      DB: bindings.d1({
        name: "jsonlee-blog-db",
        id: "6747db42-673a-405b-affd-8b8c3c987303",
      }),
      AI: bindings.ai(),
      CURSOR_ROOM: bindings.durableObject({
        worker: "jsonlee-blog",
        exportName: "CursorRoom",
      }),
    },
  },
});
