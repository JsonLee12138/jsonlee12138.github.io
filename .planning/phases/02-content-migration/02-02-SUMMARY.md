---
phase: 02-content-migration
plan: 02
subsystem: apps/cms
tags: [categories, seed, payload-cms]
dependency_graph:
  requires:
    - 02-01: Categories collection schema
  provides:
    - Seeded categories for post migration
  affects:
    - 02-03: Post migration script
tech_stack:
  added:
    - payload.create() for category seeding
    - tsx for script execution
patterns:
  - Idempotent seeding with duplicate detection
key_files:
  created:
    - apps/cms/scripts/seed-categories.ts
    - apps/cms/src/collections/Categories.ts
  modified:
    - apps/cms/payload.config.ts
    - apps/cms/src/collections/Posts.ts
    - apps/cms/package.json
decisions:
  - Category slugs are immutable identifiers (tech, project, life)
  - Bilingual titles stored as separate fields (titleEn, titleZh)
  - Script is idempotent - safe to run multiple times
metrics:
  duration_seconds: ~120
  completed: 2026-03-22
---

# Phase 02 Plan 02: Categories Seed Summary

Seed Categories collection with 3 predefined categories (tech, project, life) with bilingual titles for blog post migration.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create category seed script | e7be526 | apps/cms/scripts/seed-categories.ts, apps/cms/src/collections/Categories.ts, apps/cms/payload.config.ts, apps/cms/src/collections/Posts.ts |
| 2 | Add seed script to package.json and run | ac2e8d5 | apps/cms/package.json, apps/cms/scripts/seed-categories.ts |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed malformed .env DATABASE_URL**
- **Found during:** Task 2
- **Issue:** DATABASE_URL was split across two lines with invalid `& channel_binding=require` suffix
- **Fix:** Consolidated to single-line URL with proper sslmode=require format
- **Files modified:** apps/cms/.env

**2. [Rule 3 - Blocking] Fixed db.connect() not a function error**
- **Found during:** Task 2
- **Issue:** Seed script imported db from ../src/db and called db.connect(), but postgresAdapter returns a config object, not a connection function
- **Fix:** Removed db import and db.connect() call - getPayload() already initializes the database connection
- **Files modified:** apps/cms/scripts/seed-categories.ts

**3. [Deviation] Added category field to Posts collection**
- **Found during:** Task 1
- **Issue:** Posts collection schema did not include the category relationship field required for migration
- **Fix:** Added category relationship field (type: relationship, relationTo: categories, required: true) to Posts schema
- **Files modified:** apps/cms/src/collections/Posts.ts

## Seeded Categories

| Slug | Title (EN) | Title (ZH) |
|------|------------|------------|
| tech | Technology | 技术 |
| project | Project | 项目 |
| life | Life | 生活 |

## Verification

- [x] seed-categories.ts script created and executable
- [x] Script added to package.json as `pnpm run seed:categories`
- [x] All 3 categories exist in database with correct slugs and bilingual titles
- [x] Script is idempotent (can run multiple times safely)

## Self-Check: PASSED

All files created and commits verified.
