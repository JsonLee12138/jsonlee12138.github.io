import antfu from '@antfu/eslint-config'

export default function repoConfig(options = {}) {
  return antfu({
    formatters: true,
    unocss: true,
    astro: true,
    ...options
  })
}
