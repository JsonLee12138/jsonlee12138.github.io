---
phase: 00-turborepo-migration
plan: 03
subsystem: packages/utils
tags: [typescript, build, i18n, monorepo]
dependency_graph:
  requires:
    - "@repo/tsconfig"
  provides:
    - "@repo/utils"
    - "@repo/utils/i18n"
  affects:
    - "apps/blog"
tech_stack:
  added:
    - "tsdown ^0.12.8"
    - "@repo/utils workspace:*"
  patterns:
    - "Shared TypeScript package with tsdown build"
    - "Multi-entry point ESM package"
key_files:
  created:
    - "packages/utils/package.json"
    - "packages/utils/tsconfig.json"
    - "packages/utils/tsdown.config.ts"
    - "packages/utils/src/index.ts"
    - "packages/utils/src/i18n.ts"
  modified:
    - "apps/blog/package.json"
    - "apps/blog/src/i18n/index.ts"
    - "apps/blog/src/components/Navbar.tsx"
    - "apps/blog/src/layouts/BlogPost.astro"
    - "apps/blog/src/pages/[locale]/blog/index.astro"
    - "apps/blog/src/pages/[locale]/index.astro"
decisions:
  - "Use tsdown for TypeScript library bundling (faster than tsc)"
  - "Multi-entry point design: ./index and ./i18n for tree-shaking"
  - "Keep blog-specific messages in apps/blog, share only config/routing"
  - "Explicit imports instead of export * for better type resolution"
metrics:
  duration_seconds: 600
  completed: 2026-03-22
---

# Phase 00 Plan 03: @repo/utils Package Creation Summary

## One-liner

Created @repo/utils shared utility package with tsdown build system, migrated i18n configuration and routing utilities from apps/blog, established reusable package pattern for monorepo.

## Task Completion

| Task | Status | Description |
|------|--------|-------------|
| 1 | Done | Create @repo/utils package skeleton with package.json, tsconfig.json, src/index.ts |
| 2 | Done | Configure tsdown build with ESM output and dts generation |
| 3 | Done | Migrate i18n utilities (config, routing) to packages/utils/src/i18n.ts |
| 4 | Done | Wire apps/blog to @repo/utils, update imports, remove duplicate files |

## Build Verification

**@repo/utils build output:**
- `dist/index.js` - Main entry point (re-exports from ./i18n)
- `dist/i18n.js` - i18n utilities (SUPPORTED_LOCALES, Locale type, routing functions)
- `dist/index.d.ts` - Type definitions for main entry
- `dist/i18n.d.ts` - Type definitions for i18n module

**apps/blog build:**
- Successfully builds with 24 pages generated
- All i18n imports resolved from @repo/utils/i18n
- ESM output with proper tree-shaking

## Exports from @repo/utils/i18n

```typescript
// Constants
export const SUPPORTED_LOCALES = ['en', 'zh']
export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_LABELS: Record<Locale, string>

// Types
export type Locale

// Functions
export function withLocale(locale: Locale, path: string): string
export function toDefaultLocalePath(path: string): string
export function swapLocaleInPath(pathname: string, next: Locale): string
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed @repo/tsconfig resolution in tsdown**
- **Found during:** Task 2
- **Issue:** tsdown could not resolve "@repo/tsconfig/base.json" during build
- **Fix:** Added @repo/tsconfig as devDependency to packages/utils/package.json
- **Files modified:** packages/utils/package.json, packages/utils/tsconfig.json

**2. [Rule 3 - Blocking] Added ./i18n export to package.json**
- **Found during:** Task 3
- **Issue:** apps/blog imports from '@repo/utils/i18n' but export was missing
- **Fix:** Added multi-entry point to tsdown.config.ts and exports field to package.json
- **Files modified:** packages/utils/tsdown.config.ts, packages/utils/package.json

**3. [Rule 3 - Blocking] Fixed import path resolution in Astro build**
- **Found during:** Task 4
- **Issue:** `export * from '@repo/utils/i18n'` didn't properly export types for SSR build
- **Fix:** Changed to explicit named imports/exports in apps/blog/src/i18n/index.ts
- **Files modified:** apps/blog/src/i18n/index.ts

**4. [Rule 3 - Blocking] Fixed apps/blog tsconfig extends path**
- **Found during:** Task 2
- **Issue:** apps/blog/tsconfig.json used "@repo/tsconfig/base.json" which failed to resolve
- **Fix:** Changed to "@repo/tsconfig" (uses package.json exports field)
- **Files modified:** apps/blog/tsconfig.json

## Known Stubs

None - all exports are fully implemented and wired.

## Commits

- `c4d5c05`: feat(00-turborepo-migration-03): create @repo/utils package skeleton
- `d66e100`: feat(00-turborepo-migration-03): configure tsdown build for @repo/utils
- `6eb453e`: feat(00-turborepo-migration-03): migrate i18n utilities to @repo/utils

## Self-Check: PASSED

- [x] packages/utils/package.json exists with correct exports
- [x] packages/utils/tsdown.config.ts exists with multi-entry config
- [x] packages/utils/src/i18n.ts exists with all exports
- [x] packages/utils/dist/ contains built output (index.js, i18n.js, .d.ts files)
- [x] apps/blog/package.json has @repo/utils dependency
- [x] apps/blog builds successfully (24 pages)
- [x] All commits exist with proper format
