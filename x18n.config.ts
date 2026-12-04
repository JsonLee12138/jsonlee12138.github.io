import { defineConfig } from "@x18n/core";

export default defineConfig({
  sourceLocale: "en",
  locales: ["en", "zh"],
  namespace: { separator: "." },
  resources: [{ pattern: "src/locales/{locale}/{namespace}.json" }],
  usage: {
    calls: [{ callee: ["t", "i18n.t"] }],
  },
});
