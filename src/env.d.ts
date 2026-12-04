/// <reference types="astro/client" />

declare global {
  interface Env {
    ASSETS: Fetcher;
    SITE_ORIGIN: string;
    MODERATION_PROVIDER: string;
    DIGEST_CRON_ENABLED: string;
  }
}

export {};
