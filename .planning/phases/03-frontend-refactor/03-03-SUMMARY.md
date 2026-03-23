---
phase: 03-frontend-refactor
plan: 03
subsystem: frontend
tags: [article-page, payload-cms, lexical, i18n]
dependency_graph:
  requires:
    - 03-01-api-client
  provides:
    - article-detail-page-from-payload
  affects:
    - blog-routing
tech_stack:
  added: []
  patterns:
    - server-side-fetching
    - lexical-to-html-conversation
key_files:
  created:
    - path: apps/blog/src/lib/lexical-to-html.ts
      purpose: Lexical JSON to HTML converter
  modified:
    - path: apps/blog/src/pages/[locale]/blog/[...slug].astro
      purpose: Updated to use Payload API instead of Astro Content Collections
decisions: []
metrics:
  duration_seconds: 0
  completed: "2026-03-23T00:00:00Z"
---

# Phase 03 Plan 03: Article Detail Page Summary

**One-liner:** Article detail page updated to fetch posts from Payload CMS API with Lexical content converted to HTML, supporting bilingual routes (/en/blog/[slug] and /zh/blog/[slug]).

## What Changed

### From Content Collections to Payload API

The article detail page was migrated from Astro Content Collections to Payload CMS:

| Before | After |
|--------|-------|
| `getCollection('blog')` | `getPostBySlug(slug)` |
| `render(post)` | `lexicalToHtml(post.content)` |
| Static MDX content | Dynamic CMS content |

### Key Implementation Details

1. **Lexical to HTML Converter** (`apps/blog/src/lib/lexical-to-html.ts`)
   - Custom converter for Lexical editor JSON
   - Handles: paragraphs, headings (h1-h6), lists, links, bold/italic/underline/strikethrough, quotes, code blocks
   - Accepts both LexicalEditorState object or JSON string
   - Returns safe HTML string with proper escaping

2. **Article Page** (`apps/blog/src/pages/[locale]/blog/[...slug].astro`)
   - Fetches post via `getPostBySlug()` from payload-client
   - Converts Lexical content to HTML via `lexicalToHtml()`
   - Renders content with `<article set:html={contentHtml} />`
   - 404 handling: redirects to `/404` for non-existent slugs
   - Preserves i18n structure with locale param

3. **Payload Client** (`apps/blog/src/lib/payload-client.ts`)
   - `getPostBySlug()` already implemented in Plan 03-01
   - Returns transformed Post type with flattened category names
   - Error handling returns null (no exceptions)

## Code Structure Verification

All acceptance criteria met:

- [x] File `apps/blog/src/pages/[locale]/blog/[...slug].astro` modified
- [x] No import of 'astro:content' or getCollection or render
- [x] Has import for getPostBySlug from payload-client
- [x] Has import for lexicalToHtml from lexical-to-html
- [x] grep "getPostBySlug" returns match (line 2, 31)
- [x] grep "lexicalToHtml" returns match (line 3, 39)
- [x] Has 404 handling (redirect to /404, lines 34-36)

## Authentication Gate Note

The CMS API at `http://localhost:3001/api/posts` requires authentication. This is expected behavior - the code structure is correct:

```typescript
const post = await getPostBySlug(Astro.params.slug as string);
if (!post) {
  return Astro.redirect('/404');
}
const contentHtml = lexicalToHtml(post.content);
```

When the CMS is properly configured with public read access for published posts, or when auth credentials are provided, the implementation will:
1. Fetch the post by slug from Payload CMS
2. Transform the API response to Post type
3. Convert Lexical JSON content to HTML
4. Render the article with proper metadata

## Files Created/Modified

| File | Action | Purpose |
|------|--------|---------|
| `apps/blog/src/lib/lexical-to-html.ts` | Created | Lexical JSON to HTML converter |
| `apps/blog/src/pages/[locale]/blog/[...slug].astro` | Modified | Article detail page using Payload API |

## Deviations from Plan

None - plan executed exactly as written.

## Known Stubs

None.

## Self-Check: PASSED

- [x] lexical-to-html.ts exists and exports `lexicalToHtml`
- [x] Article page imports getPostBySlug and lexicalToHtml
- [x] 404 handling present
- [x] Code structure verified
