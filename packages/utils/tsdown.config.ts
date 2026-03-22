import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    i18n: 'src/i18n.ts',
  },
  outDir: 'dist',
  format: ['esm'],
  dts: true,
  sourcemap: false,
})
