# Phase 2: Content Migration - Context

**Gathered:** 2026-03-22
**Status:** Ready for planning

<domain>
## Phase Boundary

将现有 4 篇 Markdown/MDX 文章迁移到 Payload CMS Posts collection，保留 URL 结构和 SEO。

**Source articles:** `apps/blog/src/content/blog/*.md` (4 posts)

</domain>

<decisions>
## Implementation Decisions

### Migration approach
- **One-time script** — Node.js script to import all Markdown posts to Payload
- Script reads frontmatter + content, creates Posts via Payload API
- Manual intervention for edge cases (images, formatting issues)
- After migration: content managed exclusively in Payload Admin

### Category structure
- **New Categories Collection** in Payload with i18n support (en/zh)
- Pre-seeded with 3 categories:
  | Slug | Title (EN) | Title (ZH) |
  |------|------------|------------|
  | `tech` | Technology | 技术 |
  | `project` | Project | 项目 |
  | `life` | Life | 生活 |
- Posts → Categories: many-to-one relationship
- Category assigned during migration based on existing frontmatter or content analysis

### Frontmatter mapping
| Markdown field | Payload field | Notes |
|----------------|---------------|-------|
| `title` | `title` | Direct mapping |
| `description` | `description` | Direct mapping |
| `pubDate` | `publishedAt` | Direct mapping |
| `heroImage` | `heroImage` | Upload to Media collection, reference by ID |
| `category` | `category` | Map to Categories collection by slug |
| `draft` | `status` | `draft: true` → `status: 'draft'` |

### Content format
- Markdown body → Lexical rich text conversion
- Use `@payloadcms/richtext-lexical` markdown converter
- Preserve code blocks, images, links
- Original Markdown files **retained** in `apps/blog/src/content/blog/` as backup

### URL structure
- Preserve existing URL pattern: `/[locale]/blog/[slug]`
- Slug derived from filename (e.g., `first-post.md` → `first-post`)
- No 301 redirects needed (URLs unchanged)

### Claude's Discretion
- Exact category assignment logic for existing posts
- Image upload batching strategy
- Error handling and retry logic in migration script

</decisions>

<canonical_refs>
## Canonical References

### Posts schema
- `.planning/phases/01-infrastructure/01-01-PLAN.md` — Posts collection structure, Lexical editor config
- `apps/cms/src/collections/Posts.ts` — Canonical Posts schema definition

### Media handling
- `apps/cms/src/collections/Media.ts` — Media collection for hero images

### Categories (new)
- To be created: `apps/cms/src/collections/Categories.ts` — Categories schema with i18n

### i18n patterns
- `apps/blog/src/i18n/config.ts` — Locale configuration patterns
- `@repo/utils/i18n` — Shared i18n utilities

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **@repo/utils/i18n** — Can reuse locale detection for category i18n
- **Existing frontmatter parser** — Astro's content layer already parses frontmatter

### Established Patterns
- **i18n structure** — Categories should follow same en/zh pattern as site
- **Slug generation** — Follow existing filename-to-slug convention

### Integration Points
- Migration script runs from `apps/cms/scripts/migrate.ts` pattern
- Uses Payload's `migrate()` API for database operations

</code_context>

<deferred>
## Deferred Ideas

- **Bidirectional sync** — Keep Markdown and Payload in sync (future enhancement)
- **Markdown-first workflow** — Write in Markdown, auto-sync to Payload (backlog)
- **Category admin UI** — Full CRUD for categories in Admin (Phase 2 scope is migration only)

</deferred>

---

*Phase: 02-content-migration*
*Context gathered: 2026-03-22 via /gsd:discuss-phase*
