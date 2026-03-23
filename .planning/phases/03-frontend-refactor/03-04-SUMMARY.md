---
phase: 03-frontend-refactor
plan: 04
subsystem: auth
tags: cookie-auth, middleware, draft-preview, payload-cms

# Dependency graph
requires:
  - phase: 03-01
    provides: Payload CMS API client with TypeScript types
  - phase: 03-03
    provides: Article detail page with Lexical content rendering
provides:
  - Draft post visibility restricted to authenticated users
  - Auth middleware utilities for cookie-based authentication checks
  - API client with auth cookie forwarding capability
affects:
  - 04-comment-system (will build on auth system for comment permissions)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Cookie-based authentication using Payload CMS default payload-token
    - Page-level auth checks rather than middleware interception for draft detection
    - Conditional draft preview indicator for authenticated users

key-files:
  created:
    - apps/blog/src/middleware/auth.ts
  modified:
    - apps/blog/src/lib/payload-client.ts
    - apps/blog/src/pages/[locale]/blog/[...slug].astro

key-decisions:
  - "Used page-level auth check instead of middleware interception - cannot determine draft status without fetching post first"
  - "Auth cookie forwarded via cookie header to Payload API for draft access"
  - "Draft indicator shown visually to authenticated users viewing drafts"

patterns-established:
  - "Auth utilities exported from middleware/auth.ts: isAuthenticated(), getAuthCookie()"
  - "getPostBySlug accepts request parameter for cookie extraction"
  - "Draft posts return 404 for anonymous users, display with indicator for authenticated"

requirements-completed:
  - FRONT-03

# Metrics
duration: 15min
completed: 2026-03-23
---

# Phase 03 Plan 04: Draft Post Visibility Summary

**Cookie-based authentication for draft post preview using Payload CMS payload-token with page-level auth checks**

## Performance

- **Duration:** 15 min
- **Started:** 2026-03-23T02:48:55Z
- **Completed:** 2026-03-23T03:00:50Z
- **Tasks:** 3 completed, 1 verified
- **Files modified:** 3

## Accomplishments

- Created auth middleware utilities (isAuthenticated, getAuthCookie) checking payload-token cookie
- Updated API client getPostBySlug with includeDrafts and request parameters for authenticated requests
- Article page checks auth status, shows drafts to logged-in users with visual "DRAFT PREVIEW" indicator
- Anonymous users receive 404 for draft slugs, published posts remain public

## Task Commits

Each task was committed atomically:

1. **Task 1: Create auth middleware for draft post access** - `be89772` (feat)
2. **Task 2: Update API client to forward auth cookies** - `fb2ddd4` (feat)
3. **Task 3: Update article page to check auth for draft posts** - `ee22a91` (feat)

## Files Created/Modified

- `apps/blog/src/middleware/auth.ts` - Auth utilities: isAuthenticated() checks payload-token cookie, getAuthCookie() extracts cookie from request
- `apps/blog/src/lib/payload-client.ts` - getPostBySlug updated with includeDrafts and request parameters, cookie forwarding to Payload API
- `apps/blog/src/pages/[locale]/blog/[...slug].astro` - Auth check on page load, conditional draft fetching, 404 for anonymous on drafts, draft indicator

## Decisions Made

- **Page-level auth vs middleware:** Cannot determine draft status in middleware without fetching post first, so auth check moved to page level
- **Cookie forwarding approach:** Extract cookie from Astro.request.headers and forward to Payload API via cookie header
- **Visual draft indicator:** Added "DRAFT PREVIEW" badge for authenticated users viewing draft posts

## Deviations from Plan

None - plan executed exactly as specified.

## Issues Encountered

None - implementation followed plan without issues.

## Next Phase Readiness

- Auth system ready for comment system (Phase 04) to use for user identification
- Comment permissions can build on isAuthenticated() pattern
- User session available for associating comments with authenticated users

---
*Phase: 03-frontend-refactor*
*Completed: 2026-03-23*
