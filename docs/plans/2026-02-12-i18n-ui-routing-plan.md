# UI I18N With Locale-Prefixed Routes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement locale-prefixed UI internationalization (`/en`, `/zh`) for all interface text, with browser-language based redirect at `/` and English fallback.

**Architecture:** Use Astro route prefixes (`/[locale]/...`) as the source of truth for locale. Keep blog content source unchanged for now, and localize only UI text and route generation. Because deployment is on GitHub Pages (static hosting), root language detection is client-side redirect; unprefixed legacy routes are redirected to `/en/*` via static redirect pages (no true HTTP 301 available on GitHub Pages).

**Tech Stack:** Astro 5, React 18, TypeScript, Astro Content Collections, GitHub Pages static deployment.

---

### Task 1: Add I18N Core Modules

**Files:**
- Create: `src/i18n/config.ts`
- Create: `src/i18n/messages/en.ts`
- Create: `src/i18n/messages/zh.ts`
- Create: `src/i18n/index.ts`

**Step 1: Create locale config and supported locale constants**

```ts
// src/i18n/config.ts
export const SUPPORTED_LOCALES = ['en', 'zh'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', zh: '\u4e2d\u6587' }
```

**Step 2: Define UI dictionary shape once in `index.ts`**

```ts
export interface Messages {
  nav: { intro: string; projects: string; essays: string; contact: string; language: string }
  home: { heroBadge: string; heroTitleLead: string; heroTitleEmphasis: string; heroTitleTail: string; heroDesc: string; viewProjects: string; writingTitle: string; writingDesc: string; contactTitle: string; contactDesc: string; contactCta: string; viewAllRepos: string }
  blog: { backHome: string; allWriting: string; articleTag: string; backBlog: string; seeAllArticles: string; readArticle: string; updatedLabel: string }
  footer: { title: string; subtitle: string }
}
```

**Step 3: Add complete EN and ZH dictionaries**

```ts
// src/i18n/messages/en.ts
import type { Messages } from '../index'
export const en: Messages = { /* full object */ }

// src/i18n/messages/zh.ts
import type { Messages } from '../index'
export const zh: Messages = { /* full object */ }
```

**Step 4: Expose helpers**

```ts
export function isLocale(value: string): value is Locale { /* includes check */ }
export function getMessages(locale: Locale): Messages { /* map lookup */ }
export function detectLocaleFromAcceptLanguage(value?: string): Locale { /* zh* => zh else en */ }
```

**Step 5: Commit**

Run:
```bash
git add src/i18n
git commit -m "feat(i18n): add locale config and message dictionaries"
```

---

### Task 2: Add Locale-Aware Path Helpers

**Files:**
- Create: `src/i18n/routing.ts`

**Step 1: Add path normalizer and locale prefix helper**

```ts
import { DEFAULT_LOCALE, type Locale } from './config'

export function withLocale(locale: Locale, path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `/${locale}${normalized === '/' ? '' : normalized}`
}

export function toDefaultLocalePath(path: string): string {
  return withLocale(DEFAULT_LOCALE, path)
}
```

**Step 2: Add utility for language switch in current page**

```ts
export function swapLocaleInPath(pathname: string, next: Locale): string {
  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 0) return `/${next}`
  if (segments[0] === 'en' || segments[0] === 'zh') segments[0] = next
  else segments.unshift(next)
  return `/${segments.join('/')}`
}
```

**Step 3: Commit**

Run:
```bash
git add src/i18n/routing.ts
git commit -m "feat(i18n): add locale routing helpers"
```

---

### Task 3: Convert Main Routes To Locale-Prefixed Routes

**Files:**
- Create: `src/pages/[locale]/index.astro`
- Create: `src/pages/[locale]/about.astro`
- Create: `src/pages/[locale]/blog/index.astro`
- Create: `src/pages/[locale]/blog/[...slug].astro`
- Modify: `src/layouts/BaseLayout.astro`
- Modify: `src/layouts/BlogPost.astro`
- Modify: `src/pages/rss.xml.js` (keep current behavior but note future locale split)

**Step 1: Copy current route logic into `/[locale]/...` routes**
- Add `getStaticPaths()` in each locale route using `SUPPORTED_LOCALES`.
- Validate locale param with `isLocale`; return 404 on invalid.

**Step 2: Pass `locale` and `messages` down from Astro pages**
- In each page: `const messages = getMessages(locale)`.
- Replace hardcoded strings with dictionary values.

**Step 3: Update shared layouts for locale**
- `BaseLayout.astro`: add prop `lang: Locale` and set `<html lang={lang}>`.
- `BlogPost.astro`: date formatting with `locale === 'zh' ? 'zh-CN' : 'en-US'`, localized back links.

**Step 4: Make all internal links locale-aware**
- Use `withLocale(locale, '/')`, `withLocale(locale, '/blog')`, and per-post links.

**Step 5: Commit**

Run:
```bash
git add src/pages/[locale] src/layouts/BaseLayout.astro src/layouts/BlogPost.astro src/pages/rss.xml.js
git commit -m "feat(i18n): add locale-prefixed page routes"
```

---

### Task 4: Add Redirect Behavior For Root And Legacy Unprefixed URLs

**Files:**
- Modify: `src/pages/index.astro`
- Modify: `src/pages/about.astro`
- Modify: `src/pages/blog/index.astro`
- Modify: `src/pages/blog/[...slug].astro`
- Create: `src/components/RedirectPage.astro` (optional small reusable redirect template)

**Step 1: Root `/` browser-language redirect**
- Replace home page body with minimal redirect HTML + inline script:
  - `navigator.language.toLowerCase().startsWith('zh') ? '/zh' : '/en'`
  - `window.location.replace(target)`.
- Include `<noscript><meta http-equiv="refresh" content="0; url=/en" /></noscript>`.

**Step 2: Legacy pages redirect to default locale**
- `/about` -> `/en/about`
- `/blog` -> `/en/blog`
- `/blog/[...slug]` -> `/en/blog/${slug}`

**Step 3: Add SEO-safe canonical on redirect pages**
- Canonical points to target URL.

**Step 4: Add code comments noting GitHub Pages static limitation**
- Explicit comment: true HTTP 301 requires edge/server middleware.

**Step 5: Commit**

Run:
```bash
git add src/pages/index.astro src/pages/about.astro src/pages/blog/index.astro src/pages/blog/[...slug].astro src/components/RedirectPage.astro
git commit -m "feat(i18n): add root locale detection and legacy route redirects"
```

---

### Task 5: Localize React Components And Links

**Files:**
- Modify: `src/components/Navbar.tsx`
- Modify: `src/components/Hero.tsx`
- Modify: `src/components/WritingList.tsx`
- Modify: `src/components/Footer.astro`
- Modify: `src/pages/[locale]/index.astro`
- Modify: `src/pages/[locale]/blog/index.astro`

**Step 1: Add typed props to components for localized text**
- `Navbar`: section labels + language switch labels + `locale`.
- `Hero`: all hero copy and CTA labels.
- `WritingList`: `readArticle` label and locale-aware blog link prefix.

**Step 2: Add language switch UI in Navbar**
- Keep current page path, switch between `/en/...` and `/zh/...` using `swapLocaleInPath`.

**Step 3: Replace remaining hardcoded UI strings**
- Home headings, writing section text, contact section text, footer text, blog list labels.

**Step 4: Keep blog content text unchanged**
- Post title/description from markdown remains as-is for now.

**Step 5: Commit**

Run:
```bash
git add src/components/Navbar.tsx src/components/Hero.tsx src/components/WritingList.tsx src/components/Footer.astro src/pages/[locale]/index.astro src/pages/[locale]/blog/index.astro
git commit -m "feat(i18n): localize UI components and add language switcher"
```

---

### Task 6: SEO And Head Metadata For Locale Pages

**Files:**
- Modify: `src/components/BaseHead.astro`
- Modify: `src/layouts/BaseLayout.astro`

**Step 1: Add locale-aware canonical + alternates in `BaseHead.astro`**
- Accept props: `locale`, `pathWithoutLocale`.
- Emit:
  - canonical for current locale
  - `hreflang="en"`, `hreflang="zh"`, and `hreflang="x-default"` pointing to `/en` variant.

**Step 2: Wire BaseLayout to pass head locale props**
- Ensure each localized page passes the right path context.

**Step 3: Validate generated HTML in `dist` after build**
- Check both `/en` and `/zh` contain alternate tags.

**Step 4: Commit**

Run:
```bash
git add src/components/BaseHead.astro src/layouts/BaseLayout.astro
git commit -m "feat(i18n): add locale-aware canonical and hreflang metadata"
```

---

### Task 7: Verification, QA Checklist, And Documentation

**Files:**
- Modify: `README.md`
- Create: `docs/plans/2026-02-12-i18n-ui-routing-verification.md` (QA evidence)

**Step 1: Run build verification**

Run:
```bash
npm run build
```
Expected:
- Build completes successfully.
- `dist/en/index.html` and `dist/zh/index.html` exist.

**Step 2: Run preview and manual route checks**

Run:
```bash
npm run preview
```
Manual checks:
- `/` redirects by browser language (zh -> `/zh`, others -> `/en`).
- `/about`, `/blog`, `/blog/first-post` redirect to `/en/*`.
- Language switch keeps path segment while swapping locale.
- UI copy changes by locale.

**Step 3: Record known limitation**
- Add note in README: GitHub Pages cannot emit true HTTP 301 from app code; currently client/static redirect.

**Step 4: Commit docs and verification record**

Run:
```bash
git add README.md docs/plans/2026-02-12-i18n-ui-routing-verification.md
git commit -m "docs(i18n): add usage and deployment caveats"
```

---

### Final Integration Task

**Step 1: Squash or keep commits per team preference**
- Keep separate commits if reviewability is preferred.

**Step 2: Open PR with checklist**
- Include route matrix, redirect behavior, screenshots for EN/ZH home/blog.

**Step 3: PR acceptance criteria**
- All locale-prefixed pages accessible.
- No broken internal links.
- Browser-language root redirect works with EN fallback.
- Legacy routes land on `/en/*`.
- SEO tags include canonical + hreflang.
