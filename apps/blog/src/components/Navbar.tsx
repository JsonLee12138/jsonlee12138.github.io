import type { Locale } from '../i18n/config'
import { motion } from 'framer-motion'
import { useLenis } from 'lenis/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LOCALE_LABELS } from '../i18n/config'
import { swapLocaleInPath } from '../i18n/routing'

interface NavLabels {
  intro: string
  projects: string
  essays: string
  contact: string
  language: string
}

interface Props {
  locale: string
  labels: NavLabels
}

export default function Navbar({ locale, labels }: Props) {
  const sections = [
    { id: 'hero', label: labels.intro },
    { id: 'projects', label: labels.projects },
    { id: 'essays', label: labels.essays },
    { id: 'contact', label: labels.contact },
  ]

  const [activeSection, setActiveSection] = useState('hero')
  const [showLangMenu, setShowLangMenu] = useState(false)
  const sectionCacheRef = useRef<Array<{ id: string, top: number, bottom: number }>>([])
  const isInitializedRef = useRef(false)

  useEffect(() => {
    const initSectionCache = () => {
      const cache = sections.map((section) => {
        const element = document.getElementById(section.id)
        if (!element)
          return { id: section.id, top: 0, bottom: 0 }
        return {
          id: section.id,
          top: element.offsetTop,
          bottom: element.offsetTop + element.offsetHeight,
        }
      })
      sectionCacheRef.current = cache
      isInitializedRef.current = true
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSectionCache)
      return () => document.removeEventListener('DOMContentLoaded', initSectionCache)
    }
    else {
      initSectionCache()
    }
  }, [])

  // 使用 useLenis 回调替代 window scroll 事件 + RAF
  // Lenis 每帧都会调用此回调，已内置 RAF 同步
  useLenis(({ scroll }) => {
    if (!isInitializedRef.current)
      return

    const scrollPosition = scroll + 100
    for (const section of sectionCacheRef.current) {
      if (scrollPosition >= section.top && scrollPosition < section.bottom) {
        setActiveSection(section.id)
        break
      }
    }
  })

  const lenis = useLenis()

  const scrollTo = useCallback((id: string) => {
    lenis?.scrollTo(`#${id}`, { duration: 1.2 })
  }, [lenis])

  const switchLocale = (next: Locale) => {
    const newPath = swapLocaleInPath(window.location.pathname, next)
    window.location.href = newPath
  }

  return (
    <nav className="py-8 border-r border-border/50 flex-col h-screen w-16 hidden items-center left-0 top-0 fixed z-40 md:flex md:w-24">
      <div className="text-xl tracking-tighter font-bold font-serif mb-12">JL.</div>

      <div className="flex flex-1 flex-col gap-8 justify-center">
        {sections.map(section => (
          <button
            key={section.id}
            onClick={() => scrollTo(section.id)}
            className="group flex w-full items-center justify-center relative"
          >
            <div className="text-xs text-surface font-mono ml-4 px-2 py-1 rounded bg-ink opacity-0 pointer-events-none whitespace-nowrap transition-opacity duration-300 left-full absolute group-hover:opacity-100">
              {section.label}
            </div>

            <motion.div
              animate={{
                height: activeSection === section.id ? 24 : 8,
                backgroundColor: activeSection === section.id ? 'var(--color-ink)' : 'var(--color-border)',
              }}
              className="rounded-full w-1 transition-colors duration-300"
            />
          </button>
        ))}
      </div>

      {/* Language switcher */}
      <div className="mb-4 relative">
        <button
          onClick={() => setShowLangMenu(!showLangMenu)}
          className="text-xs text-graphite font-mono px-2 py-1 border border-transparent rounded transition-colors hover:text-ink hover:border-border"
        >
          {LOCALE_LABELS[locale as Locale]}
        </button>
        {showLangMenu && (
          <div className="mb-2 py-1 border border-border rounded bg-white min-w-[80px] shadow-lg bottom-full left-1/2 absolute -translate-x-1/2">
            {(Object.entries(LOCALE_LABELS) as [Locale, string][]).map(([loc, label]) => (
              <button
                key={loc}
                onClick={() => {
                  setShowLangMenu(false)
                  if (loc !== locale)
                    switchLocale(loc)
                }}
                className={`text-xs font-mono px-3 py-1.5 text-left w-full block transition-colors hover:bg-gray-50 ${loc === locale ? 'text-ink font-bold' : 'text-graphite'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="text-xs text-graphite font-mono rotate-180" style={{ writingMode: 'vertical-rl' }}>
        © 2026
      </div>
    </nav>
  )
}
