---
phase: 00-turborepo-migration
plan: 02
type: execute
wave: 2
tags: [monorepo, shared-config, typescript, eslint]
dependency_graph:
  requires:
    - 00-01  # Turborepo setup
  provides:
    - "@repo/tsconfig package"
    - "@repo/eslint-config package"
  affects:
    - apps/blog
tech_stack:
  added:
    - "@repo/tsconfig@0.0.0"
    - "@repo/eslint-config@0.0.0"
    - "@antfu/eslint-config@^7.2.0"
    - "eslint-plugin-astro@^1.2.3"
    - "eslint-plugin-format@^1.0.1"
    - "@unocss/eslint-plugin@^65.4.0"
  patterns:
    - "Workspace protocol (workspace:*)"
    - "Config-only packages (no build step)"
    - "ESM module exports"
key_files:
  created:
    - packages/tsconfig/package.json
    - packages/tsconfig/base.json
    - packages/eslint-config/package.json
    - packages/eslint-config/index.js
  modified:
    - apps/blog/tsconfig.json
    - apps/blog/eslint.config.js
    - apps/blog/package.json
decisions:
  - "Removed duplicate eslint/unocss dependencies from apps/blog"
  - "Made eslint-config export a function for flexibility"
metrics:
  duration_seconds: 120
  completed: "2026-03-22T08:04:47Z"
---

# Phase 00 Plan 02: Create Shared Configuration Packages Summary

## One-liner

Created @repo/tsconfig and @repo/eslint-config shared packages, migrated apps/blog to consume both via pnpm workspace protocol, eliminating config duplication.

## What Was Built

### @repo/tsconfig Package
- **Location:** `packages/tsconfig/`
- **Purpose:** Centralized TypeScript configuration for all apps
- **Exports:** `base.json` extending `astro/tsconfigs/strict` with `strictNullChecks: true`
- **Usage:** Apps extend via `"@repo/tsconfig/base.json"`

### @repo/eslint-config Package
- **Location:** `packages/eslint-config/`
- **Purpose:** Unified ESLint configuration factory based on @antfu/eslint-config
- **Dependencies:** @antfu/eslint-config, eslint-plugin-astro, eslint-plugin-format, @unocss/eslint-plugin
- **Exports:** ESM module with configurable function
- **Usage:** Apps import and call `repoConfig()` with optional overrides

### Apps/blog Migration
- **TypeScript:** Now extends `@repo/tsconfig/base.json` instead of direct astro reference
- **ESLint:** Imports from `@repo/eslint-config` instead of direct @antfu/eslint-config
- **Dependencies:** Cleaned up duplicate eslint/unocss packages (now transitive via @repo/eslint-config)
- **Workspace protocol:** Uses `workspace:*` for shared packages

## Verification Results

1. **@repo/tsconfig exists and exports base.json** - VERIFIED
2. **@repo/eslint-config exists and exports ESM config** - VERIFIED
3. **apps/blog extends both shared configs** - VERIFIED
4. **pnpm install resolves workspace packages** - VERIFIED (completed in 2.7s)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Removed duplicate dependencies**
- **Found during:** Task 3
- **Issue:** apps/blog/package.json had duplicate eslint, unocss, and astro-eslint-parser dependencies that conflicted with @repo/eslint-config
- **Fix:** Removed @antfu/eslint-config, eslint, eslint-plugin-astro, eslint-plugin-format, @unocss/eslint-plugin, astro-eslint-parser, and unocss from apps/blog devDependencies
- **Files modified:** apps/blog/package.json
- **Commit:** 279f7fc

## Key Decisions

1. **Made eslint-config export a function** - Allows apps to override defaults when needed (future-proof for apps/cms)
2. **Removed duplicate dependencies** - Apps no longer need direct eslint dependencies; they're transitive via @repo/eslint-config

## Commits

| Commit | Description |
|--------|-------------|
| 31b2aad | feat(00-turborepo-migration): create @repo/tsconfig package |
| 8a9d2c5 | feat(00-turborepo-migration): create @repo/eslint-config package |
| 279f7fc | feat(00-turborepo-migration): wire apps/blog to shared configs |

## Known Stubs

None - all configurations are fully wired and functional.

## Self-Check: PASSED

- [x] packages/tsconfig/package.json exists
- [x] packages/tsconfig/base.json exists
- [x] packages/eslint-config/package.json exists
- [x] packages/eslint-config/index.js exists
- [x] apps/blog/tsconfig.json extends @repo/tsconfig/base.json
- [x] apps/blog/eslint.config.js imports from @repo/eslint-config
- [x] All 3 commits exist and are verifiable
