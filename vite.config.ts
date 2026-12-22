import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [
      "dist/**",
      ".astro/**",
      ".cloudflare/**",
      ".wrangler/**",
      ".agents/**",
      ".artifacts/**",
      "**/*.astro",
      "docs/**",
    ],
  },
  lint: {
    ignorePatterns: [
      "dist/**",
      ".astro/**",
      ".cloudflare/**",
      ".wrangler/**",
      ".agents/**",
      ".artifacts/**",
      "**/*.astro",
      "docs/**",
    ],
  },
});
