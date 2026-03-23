---
phase: 04-comment-system
plan: 02
subsystem: blog
tags:
  - comment-system
  - i18n
  - react-component
  - api-endpoint
dependency_graph:
  requires:
    - 04-01 (Comments collection in Payload CMS)
  provides:
    - Comment submission UI
    - Comment submission API
  affects:
    - Blog post pages (will embed CommentForm)
tech_stack:
  added:
    - Astro API routes
  patterns:
    - Controlled form with validation
    - Server-side forwarding to Payload CMS
key_files:
  created:
    - apps/blog/src/components/CommentForm.tsx
    - apps/blog/src/pages/api/comments.ts
  modified:
    - apps/blog/src/i18n/messages/en.ts
    - apps/blog/src/i18n/messages/zh.ts
    - apps/blog/src/i18n/index.ts
decisions:
  - Used Astro API routes (src/pages/api/) instead of Next.js-style routes
  - Form validation on both client and server for security
  - IP address extracted from x-forwarded-for header for spam tracking
  - Comments saved with status: 'pending' for admin moderation
metrics:
  duration: ~5 minutes
  completed: 2026-03-23
---

# Phase 04 Plan 02: Comment Submission Form Summary

## One-liner

Comment submission form with i18n support (en/zh), client/server validation, and Payload CMS integration.

## Completed Tasks

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Add i18n messages for comment form UI | 4948aac | en.ts, zh.ts, index.ts |
| 2 | Create CommentForm React component | c778080 | CommentForm.tsx |
| 3 | Create comment submission API endpoint | 756ca41 | comments.ts |

## Form Component Structure

**File:** `apps/blog/src/components/CommentForm.tsx`

- **Props:** `postId` (number), `locale` ('en' | 'zh'), `messages` (BlogMessages)
- **State:** formData, errors, status (idle/submitting/success/error)
- **Validation:**
  - Name: required, min 2 chars
  - Email: required, regex validation
  - Content: required, 10-1000 chars
- **Features:**
  - Controlled inputs with real-time error clearing
  - Accessibility attributes (aria-invalid, aria-describedby)
  - Success/error message display
  - Disabled submit button during submission
- **Styling:** Tailwind classes matching design system (bg-surface, border-border, text-graphite, etc.)

## API Endpoint Testing

**File:** `apps/blog/src/pages/api/comments.ts`

**Endpoint:** `POST /api/comments`

**Request body:**
```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "content": "This is a test comment with sufficient length.",
  "postId": 1
}
```

**Validation:**
- Name: 2-50 characters
- Email: valid format (regex)
- Content: 10-1000 characters
- PostId: positive integer

**Response on success (201):**
```json
{ "success": true }
```

**Response on validation error (400):**
```json
{ "success": false, "error": "Specific error message" }
```

**Payload CMS forwarding:**
- POST to `${PAYLOAD_URL}/api/comments`
- Includes: name, email, content, post, status: 'pending', ipAddress, userAgent
- IP extracted from x-forwarded-for or x-real-ip headers

## i18n Keys Added

**English (en.ts):**
- commentFormTitle: 'Leave a Comment'
- commentFormName: 'Name'
- commentFormEmail: 'Email'
- commentFormContent: 'Comment'
- commentFormSubmit: 'Submit Comment'
- commentFormSuccess: 'Comment submitted! It will appear after approval.'
- commentFormError: 'Failed to submit comment. Please try again.'
- commentFormRequired: 'Required'
- commentFormInvalidEmail: 'Please enter a valid email'

**Chinese (zh.ts):**
- commentFormTitle: '发表评论'
- commentFormName: '姓名'
- commentFormEmail: '邮箱'
- commentFormContent: '评论'
- commentFormSubmit: '提交评论'
- commentFormSuccess: '评论已提交！审核后将显示。'
- commentFormError: '提交失败，请重试。'
- commentFormRequired: '必填'
- commentFormInvalidEmail: '请输入有效的邮箱地址'

## Validation Decisions

1. **Client-side validation:** Provides immediate feedback, improves UX
2. **Server-side validation:** Security requirement, cannot trust client
3. **Content length (10-1000):** Minimum ensures meaningful comments, maximum prevents abuse
4. **Email format:** Regex validation, no DNS verification (handled by Payload CMS if needed)
5. **IP tracking:** Captured from headers for spam detection, stored in Payload CMS

## Deviations from Plan

### Architecture Adjustment

**Plan specified:** `apps/blog/src/app/api/comments/route.ts` (Next.js-style)

**Implemented:** `apps/blog/src/pages/api/comments.ts` (Astro API route)

**Reason:** The blog is an Astro project, not Next.js. Astro uses `src/pages/api/` for API endpoints, not `src/app/api/`. The functionality is identical - serverless function deployed to Vercel.

## Next Steps

Plan 04-03 will integrate the CommentForm component into the blog post detail page.

## Self-Check: PASSED

- [x] CommentForm.tsx exists with name/email/content inputs and submit button
- [x] /api/comments endpoint exists with POST handler
- [x] i18n messages added to both en.ts and zh.ts
- [x] TypeScript compiles without errors for new files
- [x] All 3 tasks committed with proper format
