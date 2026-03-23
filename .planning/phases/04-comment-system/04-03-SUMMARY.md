---
phase: 04-comment-system
plan: 03
subsystem: frontend
tags: comments, react, astro, i18n

# Dependency graph
requires:
  - phase: 04-comment-system
    provides: Comments collection, CommentForm component
provides:
  - Comment display on article pages (COMMENT-05)
  - getCommentsByPost API client function
  - CommentList React component
affects:
  - Article detail page rendering
  - User comment viewing experience

# Tech stack
tech-stack:
  added: []
  patterns:
    - API client function with filtered fetch
    - React component with i18n support
    - Privacy-first design (email stripped from API response)

key-files:
  created:
    - apps/blog/src/components/CommentList.tsx
  modified:
    - apps/blog/src/types/post.ts
    - apps/blog/src/lib/payload-client.ts
    - apps/blog/src/pages/[locale]/blog/[...slug].astro

key-decisions:
  - Comments sorted by createdAt ascending (oldest first)
  - Email field stripped from API response for privacy
  - Empty state shown when no comments exist
  - i18n labels for English and Chinese

# Requirements completed
requirements-completed:
  - COMMENT-05

# Metrics
duration: 3min
completed: 2026-03-23
---

# Phase 04: Comment System - Plan 03 Summary

**Comment display component and API client function to fetch and render approved comments on article pages**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-23T03:35:00Z
- **Completed:** 2026-03-23T03:38:00Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments

- Added Comment and CommentsApiResponse interfaces to types/post.ts
- Created getCommentsByPost API function with approved status filter
- Built CommentList React component with i18n support
- Integrated comment form and comment list into article detail page
- Only approved comments are fetched and displayed (COMMENT-05)

## Task Commits

Each task was committed atomically:

1. **Task 1: Add Comment type and getCommentsByPost API client function** - `6887c9c` (feat)
2. **Task 2: Create CommentList component for displaying comments** - `8204633` (feat)
3. **Task 3: Integrate comments into article detail page** - `c000c56` (feat)

**Plan metadata:** Pending final commit

## Files Created/Modified

- `apps/blog/src/types/post.ts` - Added Comment and CommentsApiResponse interfaces
- `apps/blog/src/lib/payload-client.ts` - Added getCommentsByPost function to fetch approved comments
- `apps/blog/src/components/CommentList.tsx` - New React component for rendering comment list
- `apps/blog/src/pages/[locale]/blog/[...slug].astro` - Integrated CommentForm and CommentList

## Decisions Made

- Comments sorted by createdAt ascending (oldest first) for chronological thread view
- Email field stripped from API response before returning to protect commenter privacy
- Filter uses `where[status][equals]=approved` to only show moderated comments
- Empty state displays "No comments yet" / "暂无评论" when no comments exist
- Date formatting uses Intl.DateTimeFormat for locale-aware display (en-US / zh-CN)

## Deviations from Plan

None - plan executed exactly as written.

## Verification

Per success criteria:

1. Approved comments displayed on article pages (COMMENT-05) - **DONE**
2. Comment form appears below article content - **DONE**
3. Comments sorted oldest-first by createdAt - **DONE**
4. Empty state shown when no comments exist - **DONE**
5. Commenter email NOT exposed in UI (privacy) - **DONE** (stripped in API layer)
6. Dates formatted per locale (en-US / zh-CN) - **DONE**

## Implementation Details

### API Client Pattern

```typescript
export async function getCommentsByPost(postId: number): Promise<Omit<Comment, 'email'>[]>
```

- Fetches from `/api/comments?where[post][equals]={postId}&where[status][equals]=approved&sort=createdAt&limit=100`
- Returns empty array on error (consistent with existing API client pattern)
- Strips email field from each comment before returning

### CommentList Component

- Uses 'use client' directive for React island in Astro
- Props: `comments` (array), `locale` ('en' | 'zh')
- Empty state: centered gray text in rounded border box
- Comment card: bg-surface, border-border, p-6 styling
- Name: font-serif, text-lg, font-semibold
- Date: text-sm, text-gray-500
- Content: text-graphite, leading-relaxed, whitespace-pre-wrap

---
*Phase: 04-comment-system*
*Completed: 2026-03-23*
