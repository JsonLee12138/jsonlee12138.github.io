---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
current_phase: 04.1
status: unknown
last_updated: "2026-03-23T04:39:34.893Z"
progress:
  total_phases: 6
  completed_phases: 6
  total_plans: 22
  completed_plans: 22
---

# State: Blog CMS + 评论系统

**Last Updated:** 2026-03-23
**Current Phase:** 04.1

---

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-22)

**Core value:** 通过 Payload CMS 管理博客文章，支持读者评论互动

**Current focus:** Phase 04.1 — i18n-article-fix (COMPLETE)

---

## Phase Progress

| Phase | Name | Status | Plans | Progress |
|-------|------|--------|-------|----------|
| 1 | 基础设施 | ● | 4/4 | 100% |
| 2 | 内容迁移 | ● | 3/3 | 100% |
| 3 | 前端重构 | ● | 4/4 | 100% |
| 4 | 评论系统 | ● | 4/4 | 100% |
| 4.1 | i18n 文章数据修复 | ● | 4/4 | 100% |

---

## Requirements Status

- **v1 Requirements:** 26 total (22 original + 4 i18n)
- **Complete:** 22
- **In Progress:** 0
- **Pending:** 0

---

## Current Wave

None — awaiting phase planning

---

## Notes

- **2026-03-23:** Completed Plan 04.1-04 - Migrated all existing articles to bilingual structure (titleEn/titleZh, slugEn/slugZh, contentEn/contentZh, excerptEn/excerptZh) via PostgreSQL migration script
- **2026-03-23:** Completed Plan 04.1-03 - Article detail page updated to use locale-specific slug lookup and content rendering
- **2026-03-23:** Completed Plan 04.1-02 - API client and types updated for bilingual fields (titleEn/titleZh, slugEn/slugZh, contentEn/contentZh, excerptEn/excerptZh), getPostBySlugForLocale function added, getStaticPaths fixed for bilingual slug generation
- **2026-03-23:** Completed Plan 04.1-01 - Posts Collection schema updated with bilingual fields (titleEn/titleZh, slugEn/slugZh, contentEn/contentZh, excerptEn/excerptZh) and public read access
- **2026-03-23:** Completed Plan 04-04 - Comments admin UI with moderation optimization (status sidebar, access control)
- **2026-03-23:** Completed Plan 04-02 - Comment submission form with i18n support, validation, and Payload CMS API integration
- **2026-03-23:** Completed Plan 04-01 - Comments collection with post relationship and status workflow (pending/approved/rejected)
- **2026-03-23:** Completed Plan 03-04 - Draft post visibility with cookie-based auth using payload-token
- **2026-03-23:** Completed Plan 03-03 - Article detail page updated to use Payload CMS API with Lexical content to HTML conversion
- **2026-03-23:** Completed Plan 03-02 - Blog list page updated to use Payload CMS API with i18n support
- **2026-03-23:** Completed Plan 03-01 - Payload CMS API client with TypeScript types and vitest tests
- **2026-03-22:** Completed Plan 02-03 - Migration script created, all 5 blog posts imported to Payload CMS
- **2026-03-22:** Completed Plan 02-02 - Categories seeded with tech/project/life for post migration
- **2026-03-22:** Completed Plan 02-01 - Categories collection with i18n support and Posts relationship
- **2026-03-22:** Completed Plan 01-04 - Vercel deployment configuration with Next.js serverless and routing
- **2026-03-22:** Completed Plan 01-01 - Payload CMS 3.0 installed with Posts and Media collections
- **2026-03-22:** Completed Plan 00-03 - Created @repo/utils package with tsdown build, migrated i18n utilities

### Decisions

- [Phase 04.1-i18n]: Phase 04.1 complete - All 4 plans executed, bilingual article routing working
- [Phase 04-03]: Comments sorted oldest-first (ascending) for chronological thread view
- [Phase 04-03]: Email stripped from API response to protect commenter privacy
- [Phase 04-02]: Used Astro API routes (src/pages/api/) instead of Next.js-style routes - blog is Astro project
- [Phase 04-02]: Form validation on both client and server - UX + security
- [Phase 04-02]: IP address extracted from x-forwarded-for header for spam tracking
- [Phase 04-02]: Comments saved with status: 'pending' for admin moderation
- [Phase 04-comment-system]: Email validation uses inline validate function with regex pattern
- [Phase 04-comment-system]: Content field limited to 1000 characters via maxLength constraint
- [Phase 03-frontend-refactor]: Page-level auth check instead of middleware interception - cannot determine draft status without fetching post first
- [Phase 03-frontend-refactor]: Auth cookie forwarded via cookie header to Payload API for draft access
- [Phase 03-frontend-refactor]: Draft indicator shown visually to authenticated users viewing drafts
- Use tsdown for TypeScript library bundling (faster than tsc)
- Multi-entry point design: ./index and ./i18n for tree-shaking
- Keep blog-specific messages in apps/blog, share only config/routing
- Explicit imports instead of export * for better type resolution
- [Phase 01-infrastructure]: Used @payloadcms/db-postgres (not db-postgresql) - correct package name
- [Phase 02-content-migration]: Used separate titleEn/titleZh fields for i18n categories instead of nested locale objects
- [Phase 04.1-i18n]: Used direct PostgreSQL connection for migration instead of Payload API to avoid schema sync issues
- [Phase 04.1-i18n]: Migration script is idempotent - checks for existing columns before adding

---

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 260323-o5p | 修复 CMS 认证错误：Categories 公开访问 + 移除 blog credentials | 2026-03-23 | fcafada | [260323-o5p-cms-categories-blog-credentials](./quick/260323-o5p-cms-categories-blog-credentials/) |

*Last updated: 2026-03-22 after roadmap creation*

- [Phase 01-infrastructure]: Separated database config into dedicated db.ts module for cleaner organization
- [Phase 01-infrastructure]: Used redirect page for admin routing instead of proxy middleware - simpler for local dev, Vercel handles production routing
- [Phase 02-content-migration]: Category slugs are immutable identifiers (tech, project, life)
- [Phase 02-content-migration]: Bilingual titles stored as separate fields (titleEn, titleZh)
- [Phase 02-content-migration]: Seed script is idempotent - safe to run multiple times
- [Phase 03-frontend-refactor]: API client uses RawPost interface internally, transforms to clean Post type for app usage
- [Phase 03-frontend-refactor]: Error handling returns empty array/null rather than throwing for simpler caller code
