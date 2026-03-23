---
gsd_summary_version: 1.0
phase: 03-frontend-refactor
plan: 02
type: execute
wave: 2
tags: [blog-list, payload-api, i18n]
dependency_graph:
  requires: [03-01]
  provides: [blog-list-page]
  affects: [apps/blog/src/pages/[locale]/blog/index.astro]
tech_stack:
  added: []
  patterns: [Payload CMS API integration, i18n route handling]
key_files:
  created: []
  modified:
    - apps/blog/src/pages/[locale]/blog/index.astro
decisions: []
metrics:
  duration: ~15min
  completed: 2026-03-23
---

# Phase 03 Plan 02: Blog List Page Summary

**One-liner:** Updated blog list page to fetch posts from Payload CMS API using `getPublishedPosts()` instead of Astro Content Collections, preserving i18n support for both English and Chinese locales.

## What Changed

Replaced Astro Content Collections with Payload CMS API for the blog list page:

| Before (Content Collections) | After (Payload CMS API) |
|------------------------------|-------------------------|
| `getCollection('blog')` from `astro:content` | `getPublishedPosts({ limit: 50 })` from `payload-client` |
| `post.data.title`, `post.data.description` | `post.title`, `post.excerpt` |
| Markdown frontmatter fields | Payload Post type fields |
| Local file-based content | CMS API-driven content |

## Implementation Details

### Files Modified

- `apps/blog/src/pages/[locale]/blog/index.astro` - Main blog list page

### Key Changes

1. **Import changes:** Removed `astro:content` import, added `getPublishedPosts` from payload-client and `Post` type

2. **Data fetching:** Replaced Content Collections query with `getPublishedPosts({ limit: 50 })`

3. **Post card rendering:**
   - Title: `post.title`
   - Excerpt: `post.excerpt`
   - Date: `formatDate(post.publishedAt)` with locale-aware formatting
   - Hero image: `post.heroImage.url` (direct URL string)
   - Category: `post.categoryNameZh` or `post.categoryNameEn` based on locale

4. **UI preserved:** All existing UI structure maintained (SectionHeader, grid layout, hover effects, back-to-home link)

5. **Empty state:** Shows "No articles yet" when `posts.length === 0`

6. **i18n support:** Both `/en/blog` and `/zh/blog` routes work with locale-specific messages

### Verification Results

User verification completed:
- Blog list page structure confirmed correct
- Properly uses `getPublishedPosts()` from payload-client
- Empty state message is expected (requires CMS authentication)
- Code ready for when CMS is running with proper API access

## Deviations from Plan

None - plan executed exactly as written.

## Known Stubs

None - all functionality implemented as specified.

## Requirements Covered

- FRONT-01: Blog list page displays posts from Payload CMS
- FRONT-04: i18n support preserved for en/zh locales

## Commits

- `764fb1f`: feat(03-frontend-refactor-02): update blog list page to use Payload CMS API

## Self-Check: PASSED

- [x] File `apps/blog/src/pages/[locale]/blog/index.astro` exists and modified
- [x] No import of 'astro:content' or getCollection
- [x] Has import for getPublishedPosts from payload-client
- [x] Has import for Post type from types/post
- [x] Contains category display using categoryNameEn/categoryNameZh
- [x] Contains empty state check (posts.length === 0)
- [x] Commit exists for this plan
