import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [
      "dist/**",
      ".astro/**",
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
      ".wrangler/**",
      ".agents/**",
      ".artifacts/**",
      "**/*.astro",
      "docs/**",
    ],
  },
});
