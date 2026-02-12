import { useState, useEffect, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import { swapLocaleInPath } from "../i18n/routing";
import { LOCALE_LABELS } from "../i18n/config";
import type { Locale } from "../i18n/config";

interface NavLabels {
  intro: string;
  projects: string;
  essays: string;
  contact: string;
  language: string;
}

interface Props {
  locale: string;
  labels: NavLabels;
}

const sectionIds = ["hero", "projects", "essays", "contact"] as const;

export default function Navbar({ locale, labels }: Props) {
  const sections = [
    { id: "hero", label: labels.intro },
    { id: "projects", label: labels.projects },
    { id: "essays", label: labels.essays },
    { id: "contact", label: labels.contact },
  ];

  const [activeSection, setActiveSection] = useState("hero");
  const [showLangMenu, setShowLangMenu] = useState(false);
  const sectionCacheRef = useRef<Array<{ id: string; top: number; bottom: number }>>([]);
  const rafRef = useRef<number>();
  const isInitializedRef = useRef(false);

  useEffect(() => {
    const initSectionCache = () => {
      const cache = sections.map((section) => {
        const element = document.getElementById(section.id);
        if (!element) return { id: section.id, top: 0, bottom: 0 };
        return {
          id: section.id,
          top: element.offsetTop,
          bottom: element.offsetTop + element.offsetHeight,
        };
      });
      sectionCacheRef.current = cache;
      isInitializedRef.current = true;
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSectionCache);
      return () => document.removeEventListener('DOMContentLoaded', initSectionCache);
    } else {
      initSectionCache();
    }
  }, []);

  const handleScroll = useCallback(() => {
    if (!isInitializedRef.current) return;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = requestAnimationFrame(() => {
      const scrollPosition = window.scrollY + 100;

      for (const section of sectionCacheRef.current) {
        if (scrollPosition >= section.top && scrollPosition < section.bottom) {
          setActiveSection(section.id);
          break;
        }
      }
    });
  }, []);

  useEffect(() => {
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [handleScroll]);

  const scrollTo = useCallback((id: string) => {
    const section = sectionCacheRef.current.find((s) => s.id === id);
    if (section) {
      window.scrollTo({
        top: section.top,
        behavior: "smooth",
      });
    }
  }, []);

  const switchLocale = (next: Locale) => {
    const newPath = swapLocaleInPath(window.location.pathname, next);
    window.location.href = newPath;
  };

  return (
    <nav className="fixed top-0 left-0 h-screen w-16 md:w-24 hidden md:flex flex-col items-center py-8 z-40 border-r border-border/50">
      <div className="text-xl font-serif font-bold mb-12 tracking-tighter">JL.</div>

      <div className="flex-1 flex flex-col justify-center gap-8">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => scrollTo(section.id)}
            className="group relative flex items-center justify-center w-full"
          >
            <div className="absolute left-full ml-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-ink text-surface text-xs font-mono py-1 px-2 rounded whitespace-nowrap pointer-events-none">
              {section.label}
            </div>

            <motion.div
              animate={{
                height: activeSection === section.id ? 24 : 8,
                backgroundColor: activeSection === section.id ? "var(--color-ink)" : "var(--color-border)",
              }}
              className="w-1 rounded-full transition-colors duration-300"
            />
          </button>
        ))}
      </div>

      {/* Language switcher */}
      <div className="relative mb-4">
        <button
          onClick={() => setShowLangMenu(!showLangMenu)}
          className="text-xs font-mono text-graphite hover:text-ink transition-colors px-2 py-1 rounded border border-transparent hover:border-border"
        >
          {LOCALE_LABELS[locale as Locale]}
        </button>
        {showLangMenu && (
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-white border border-border rounded shadow-lg py-1 min-w-[80px]">
            {(Object.entries(LOCALE_LABELS) as [Locale, string][]).map(([loc, label]) => (
              <button
                key={loc}
                onClick={() => {
                  setShowLangMenu(false);
                  if (loc !== locale) switchLocale(loc);
                }}
                className={`block w-full text-left text-xs font-mono px-3 py-1.5 hover:bg-gray-50 transition-colors ${
                  loc === locale ? 'text-ink font-bold' : 'text-graphite'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="text-xs font-mono text-graphite rotate-180" style={{ writingMode: 'vertical-rl' }}>
        © 2026
      </div>
    </nav>
  );
}
