---
phase: 04-comment-system
plan: 04
subsystem: apps/cms
tags: [payload-cms, admin-ui, comments, moderation]
dependency_graph:
  requires: [04-01]
  provides: [COMMENT-06]
  affects: [apps/cms/src/collections/Comments.ts]
tech_stack:
  added: []
  patterns: [admin UI configuration, access control, sidebar positioning]
key_files:
  created: []
  modified: [apps/cms/src/collections/Comments.ts]
decisions:
  - "Removed email from defaultColumns to optimize for moderation workflow"
  - "Added preview function showing first 100 chars of comment content"
  - "Positioned status field in sidebar for easy moderator access"
  - "Access control: public read/create, admin-only update/delete"
metrics:
  duration_seconds: 120
  completed: "2026-03-23T03:36:06Z"
---

# Phase 04 Plan 04: Configure Payload Admin UI for Comment Management Summary

**One-liner:** Enhanced Comments collection admin UI with moderation-optimized list view, sidebar status field, and access control for admin-only modifications.

## Overview

This plan configured the Payload Admin UI for efficient comment moderation workflow, enabling admins to:
- View all comments in an optimized list view
- See comment status (pending/approved/rejected) prominently displayed
- Change comment status from the edit view with sidebar positioning
- Delete comments (admin-only)

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Enhance Comments collection admin UI configuration | `b4986d4` | `apps/cms/src/collections/Comments.ts` |
| 2 | Verify admin UI comment management functionality | `b4986d4` | `apps/cms/src/collections/Comments.ts` |

## Admin UI Configuration Summary

### List View Optimization

**Before:** `['name', 'email', 'post', 'status', 'createdAt']`

**After:** `['name', 'post', 'status', 'createdAt']`

- Removed `email` from default columns - less relevant for quick moderation decisions
- Status prominently displayed for filtering pending comments

### Preview Function

Added `preview` function to show comment content snippet in list view:
```typescript
preview: (doc) => ((doc?.content as string)?.slice(0, 100) || '') + '...'
```

### Status Field Sidebar Positioning

Status field now positioned in sidebar for easy access during moderation:
```typescript
{
  name: 'status',
  type: 'select',
  admin: {
    position: 'sidebar',
  },
}
```

### Access Control

Added access control to restrict modifications to authenticated admins:
```typescript
const isAdmin: Access = ({ req: { user } }) => !!user

access: {
  read: () => true,      // Public can read (for API)
  create: () => true,    // Public can submit comments
  update: isAdmin,       // Only admins can moderate
  delete: isAdmin,       // Only admins can delete
}
```

## Verification Steps

1. Navigate to `/admin` in browser
2. Click on "Comments" in left navigation
3. Verify list view shows: name, post, status, createdAt columns
4. Click on a comment to edit
5. Verify status field appears in sidebar
6. Change status from pending to approved
7. Save and verify the change reflects in list view
8. Test delete functionality

## Deviations from Plan

None - plan executed exactly as written.

## Admin Workflow

The configured admin UI supports this moderation workflow:

1. **Review pending comments:** Admin navigates to Comments, sees all comments with status column
2. **Quick status change:** Click comment, status field in sidebar for easy access, change to approved/rejected
3. **Delete spam:** Remove unwanted comments with delete action
4. **Content preview:** First 100 chars visible for quick context

## Requirement Status

- **COMMENT-06:** Admin 后台管理评论 (审核、删除) - **COMPLETE**

## Files Modified

- `apps/cms/src/collections/Comments.ts` - Admin UI configuration, access control

## Commits

- `b4986d4` - feat(04-04): enhance Comments admin UI with moderation optimization
- `8ccbb42` - docs(04-04): complete 04-04 plan

## Self-Check: PASSED

- [x] SUMMARY.md created at `.planning/phases/04-comment-system/04-04-SUMMARY.md`
- [x] Task commit `b4986d4` exists
- [x] Final commit `8ccbb42` exists
- [x] STATE.md updated with plan progress
- [x] ROADMAP.md updated to show 04-04 complete
- [x] REQUIREMENTS.md updated with COMMENT-06 complete
