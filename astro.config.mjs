import cloudflare from "@astrojs/cloudflare";
import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import UnoCSS from "@unocss/astro";
import { X18nDevtools } from "@x18n/devtools/vite";
import { defineConfig } from "astro/config";

const isAstroDev = process.argv.includes("dev");

export default defineConfig({
  site: process.env.SITE_URL || "https://jsonlee12138.com",
  output: "static",
  trailingSlash: "never",
  build: {
    format: "file",
  },
  session: false,
  adapter: cloudflare({ imageService: "passthrough", remoteBindings: false }),
  integrations: [
    UnoCSS({ injectReset: true }),
    react(),
    mdx(),
    sitemap({
      i18n: {
        defaultLocale: "en",
        locales: {
          en: "en",
          zh: "zh-CN",
        },
      },
    }),
  ],
  i18n: {
    defaultLocale: "en",
    locales: ["en", "zh"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  vite: {
    plugins: isAstroDev ? [X18nDevtools()] : [],
  },
});
