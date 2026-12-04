import { defineConfig, presetWind4, transformerDirectives } from "unocss";

export default defineConfig({
  presets: [presetWind4()],
  transformers: [transformerDirectives()],
  theme: {
    font: {
      display: '"Instrument Serif", "Newsreader", "Songti SC", "Noto Serif SC", Georgia, serif',
      serif: '"Instrument Serif", "Newsreader", "Songti SC", "Noto Serif SC", Georgia, serif',
      sans: '"Inter", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      mono: '"Maple Mono", "Maple Mono NF CN", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    },
    colors: {
      canvas: "var(--bg-canvas)",
      surface: "var(--bg-surface)",
      elevated: "var(--bg-elevated)",
      hairline: "var(--border-hairline)",
      rim: "var(--border-rim-top)",
      phosphor: "var(--accent-phosphor)",
      ink: {
        DEFAULT: "var(--text-primary)",
        secondary: "var(--text-secondary)",
        muted: "var(--text-muted)",
      },
    },
  },
});
