import { SUPPORTED_LOCALES, DEFAULT_LOCALE, type Locale } from './config'
import { en } from './messages/en'
import { zh } from './messages/zh'

export type { Locale }
export { SUPPORTED_LOCALES, DEFAULT_LOCALE, LOCALE_LABELS } from './config'

export interface Messages {
  nav: { intro: string; projects: string; essays: string; contact: string; language: string }
  home: {
    heroBadge: string
    heroTitleLead: string
    heroTitleEmphasis: string
    heroTitleTail: string
    heroDesc: string
    viewProjects: string
    selectedProjects: string
    viewAllRepos: string
    writingTitle: string
    writingDesc: string
    contactTitle: string
    contactDesc: string
    contactCta: string
  }
  blog: {
    backHome: string
    allWriting: string
    writingDesc: string
    articleTag: string
    backBlog: string
    seeAllArticles: string
    readArticle: string
    updatedLabel: string
  }
  footer: { title: string; subtitle: string }
}

const messages: Record<Locale, Messages> = { en, zh }

export function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function getMessages(locale: Locale): Messages {
  return messages[locale]
}

export function detectLocaleFromNavigator(): Locale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE
  const lang = navigator.language?.toLowerCase() ?? ''
  return lang.startsWith('zh') ? 'zh' : 'en'
}
