import { useEffect, useState, type MouseEvent } from "react";

export interface EditorialChapter {
  id: string;
  roman: string;
  label: string;
}

export interface RomanChapterNavProps {
  chapters: readonly EditorialChapter[];
  ariaLabel: string;
  headingLabel?: string;
}

export interface ChapterIntersectionSample {
  id: string;
  isIntersecting: boolean;
  intersectionRatio: number;
  top: number;
}

export function selectActiveChapterId(
  chapters: readonly EditorialChapter[],
  samples: readonly ChapterIntersectionSample[],
  fallbackId?: string,
): string | null {
  if (chapters.length === 0) {
    return null;
  }

  const intersecting = samples.filter((sample) => sample.isIntersecting);
  if (intersecting.length > 0) {
    const order = new Map(chapters.map((chapter, index) => [chapter.id, index]));
    intersecting.sort((a, b) => {
      if (Math.abs(b.intersectionRatio - a.intersectionRatio) > 0.15) {
        return b.intersectionRatio - a.intersectionRatio;
      }
      return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
    });
    return intersecting[0].id;
  }

  return fallbackId ?? chapters[0].id;
}

export function RomanChapterNav({ chapters, ariaLabel, headingLabel }: RomanChapterNavProps) {
  const [activeId, setActiveId] = useState<string>(chapters[0]?.id ?? "");

  useEffect(() => {
    if (chapters.length === 0) return;
    setActiveId((prev) => (chapters.some((c) => c.id === prev) ? prev : chapters[0].id));
  }, [chapters]);

  useEffect(() => {
    if (
      chapters.length === 0 ||
      typeof document === "undefined" ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const elements = chapters
      .map((chapter) => document.getElementById(chapter.id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) {
      return;
    }

    const latestById = new Map<string, ChapterIntersectionSample>();

    const resolveBoundaryActiveId = (): string | null => {
      if (typeof window === "undefined") return null;
      const scrollBottom = window.scrollY + window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      if (docHeight > 0 && scrollBottom >= docHeight - 36) {
        return chapters[chapters.length - 1]?.id ?? null;
      }
      if (window.scrollY <= 36) {
        return chapters[0]?.id ?? null;
      }
      return null;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (!id) continue;
          latestById.set(id, {
            id,
            isIntersecting: entry.isIntersecting,
            intersectionRatio: entry.intersectionRatio,
            top: entry.boundingClientRect.top,
          });
        }

        const boundaryId = resolveBoundaryActiveId();
        if (boundaryId) {
          setActiveId(boundaryId);
          return;
        }

        setActiveId((current) => {
          const next = selectActiveChapterId(chapters, [...latestById.values()], current);
          return next ?? current;
        });
      },
      {
        rootMargin: "-15% 0px -40% 0px",
        threshold: [0, 0.2, 0.5, 0.8, 1],
      },
    );

    for (const el of elements) {
      observer.observe(el);
    }

    const handleScrollBoundary = () => {
      const boundaryId = resolveBoundaryActiveId();
      if (boundaryId) {
        setActiveId(boundaryId);
      }
    };

    window.addEventListener("scroll", handleScrollBoundary, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", handleScrollBoundary);
    };
  }, [chapters]);

  if (chapters.length === 0) {
    return null;
  }

  const firstRoman = chapters[0]?.roman ?? "I";
  const lastRoman = chapters[chapters.length - 1]?.roman ?? firstRoman;

  const handleNavigate = (event: MouseEvent<HTMLAnchorElement>, chapterId: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    const target = typeof document !== "undefined" ? document.getElementById(chapterId) : null;
    if (!target) {
      return;
    }
    event.preventDefault();
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
    setActiveId(chapterId);

    if (typeof window !== "undefined" && typeof window.history?.replaceState === "function") {
      window.history.replaceState(null, "", `#${chapterId}`);
    }
  };

  return (
    <nav
      aria-label={ariaLabel}
      data-roman-chapter-nav="true"
      className="hidden xl:block fixed bottom-6 left-6 z-[35] w-44"
    >
      <div className="os-panel p-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-muted">
          <span>{headingLabel ?? ariaLabel}</span>
          <span className="font-display text-[11px] normal-case tracking-normal text-ink-secondary">
            {firstRoman}–{lastRoman}
          </span>
        </div>

        <ol className="mt-2.5 space-y-1.5" role="list">
          {chapters.map((chapter) => {
            const isActive = activeId === chapter.id;
            return (
              <li key={chapter.id}>
                <a
                  href={`#${chapter.id}`}
                  aria-current={isActive ? "location" : undefined}
                  data-chapter-id={chapter.id}
                  data-chapter-active={isActive ? "true" : "false"}
                  onClick={(event) => handleNavigate(event, chapter.id)}
                  className="group flex items-baseline gap-2 rounded-sm py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-phosphor"
                >
                  <span
                    className={`truncate tracking-tight transition-colors ${
                      isActive ? "font-semibold text-ink" : "text-ink-muted group-hover:text-ink"
                    }`}
                  >
                    {chapter.label}
                  </span>
                  <span
                    aria-hidden="true"
                    data-chapter-leader="true"
                    className={`flex-1 border-b border-dotted transition-colors ${
                      isActive ? "border-strong" : "border-hairline group-hover:border-strong/60"
                    }`}
                  />
                  <span
                    className={`shrink-0 font-display text-xs tabular-nums transition-colors ${
                      isActive ? "font-medium text-phosphor" : "text-ink-muted group-hover:text-ink"
                    }`}
                  >
                    {chapter.roman}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
