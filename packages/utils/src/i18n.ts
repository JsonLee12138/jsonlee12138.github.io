// @repo/utils - i18n utilities
// Shared internationalization configuration and helpers

export const SUPPORTED_LOCALES = ['en', 'zh'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', zh: '中文' }

export function withLocale(locale: Locale, path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `/${locale}${normalized === '/' ? '' : normalized}`
}

export function toDefaultLocalePath(path: string): string {
  return withLocale(DEFAULT_LOCALE, path)
}

export function swapLocaleInPath(pathname: string, next: Locale): string {
  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 0) return `/${next}`
  if (segments[0] === 'en' || segments[0] === 'zh') segments[0] = next
  else segments.unshift(next)
  return `/${segments.join('/')}`
}
