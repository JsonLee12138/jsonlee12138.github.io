import { defineConfig, presetWind4, transformerDirectives } from "unocss";

export default defineConfig({
  presets: [presetWind4()],
  transformers: [transformerDirectives()],
  theme: {
    font: {
      grotesk: '"Inter", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      display: '"Instrument Serif", "Newsreader", "Songti SC", "Noto Serif SC", Georgia, serif',
      editorial: '"Newsreader", "Instrument Serif", "Songti SC", "Noto Serif SC", Georgia, serif',
      serif: '"Instrument Serif", "Newsreader", "Songti SC", "Noto Serif SC", Georgia, serif',
      sans: '"Inter", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      mono: '"Maple Mono", "Maple Mono NF CN", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    },
    colors: {
      canvas: "var(--bg-canvas)",
      surface: "var(--bg-surface)",
      elevated: "var(--bg-elevated)",
      stone: "var(--bg-stone)",
      hairline: "var(--border-hairline)",
      strong: "var(--border-strong)",
      rim: "var(--border-strong)",
      gridline: "var(--border-grid)",
      phosphor: "var(--accent-phosphor)",
      editorial: "var(--accent-editorial)",
      ink: {
        DEFAULT: "var(--text-primary)",
        secondary: "var(--text-secondary)",
        muted: "var(--text-muted)",
      },
    },
  },
});
