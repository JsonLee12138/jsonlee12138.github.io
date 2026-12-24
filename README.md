# JsonLee12138 Personal Workbench (`jsonlee12138.com`)

A classic Macintosh Platinum & phosphor-CRT inspired bilingual (`zh` / `en`) personal workbench, Indie Product showcase, Everyday AI Weekly, Essays notebook, live multiplayer cursor room, and Lexical + AI-moderated comment platform deployed on Cloudflare Workers.

---

## Architecture Highlights

- **Frontend Framework**: Astro 7 (static editorial pages + server API routes via `@astrojs/cloudflare`) + React 19 islands + UnoCSS (`vp check` with oxlint / oxfmt) + `@x18n/core`.
- **Multiplayer Presence**: Durable Object (`CursorRoom`) over `/api/presence/ws` paired with a unified platform-wide **Visitor Profile & Cursor Studio** (`CursorPanel`). Visitors get an OS-derived default nickname or edit their global nickname in one place across cursors and comments, or sign in via **GitHub OAuth 2.0 + PKCE (`S256`)** (with GitHub username `JsonLee12138` automatically assigned `owner` role).
- **Rich Markdown Comments**: Built with **Lexical (`0.54.0`)** (`QuoteNode`, `CodeNode`, `ListNode`, `LinkNode`, floating link validator, `/` slash command menu, `Cmd/Ctrl + Enter` submit) serializing strictly to the XSS-sanitized Markdown whitelist (`src/lib/security/sanitize.ts`) and using **UUID v7** (`src/lib/uuid7.ts`) for all comment, session, moderation job, and client idempotency keys (`c_<uuidv7>`) so PostgreSQL / D1 migrations stay time-ordered.
- **Two-Stage Comment Auto-Moderation (L0 + L1 + Async Rescue)**:
  - **L0 Deterministic Guard (`src/lib/moderation/rules.ts`)**: Instant auto-approval for authenticated `owner` comments (`JsonLee12138`), and immediate rejection for prompt-injection payloads, excessive link spam (`>= 4` links), or repeated-character floods.
  - **L1 Fast Inline AI Race (`src/pages/api/comments/index.ts`)**: New comments are persisted idempotently in D1 (`comments`), then raced up to **2.5s** against **Cloudflare Workers AI** (`@cf/meta/llama-3.1-8b-instruct`) / configured LLM provider:
    - High-confidence `APPROVE` or `REJECT` settles inline and returns **HTTP `201 Created`** so the comment appears right away without waiting for page reloads.
    - Borderline (`NEED_HUMAN`), slow, or degraded runs return **HTTP `202 Accepted`**, continue via `ctx.waitUntil(...)`, and notify the owner via Resend signed action links or get rescued by the Cron job (`*/15 * * * *`).
- **Real RSS Feeds**: All 5 Atom-compliant RSS 2.0 feeds work natively from Astro static endpoints (`src/lib/rss.ts`):
  - `/rss.xml` (All published English + Chinese Weekly & Essays)
  - `/en/rss.xml` (English Weekly & Essays)
  - `/zh/rss.xml` (Chinese Weekly & Essays)
  - `/weekly/rss.xml` (All Weekly issues)
  - `/zh/weekly/rss.xml` (Chinese Weekly issues)

---

## Development & Verification

```bash
pnpm install
pnpm dev         # Starts Astro dev server with X18nDevtools
pnpm verify      # Runs astro check && vp check && x18n check && vitest run && vp run build
```

---

## Authoring Content & Multilingual Workflow (Weekly & Essays)

Weekly issues and Essays support two low-friction publishing modes powered by `src/lib/editorial.ts`:

### Option A — Write in One Language (Zero-404 Cross-Locale Fallback)

You only need to write in your preferred language first (for example `locale: zh`):

```bash
pnpm new:essay my-note --locale=zh --title="我的笔记"
pnpm new:weekly awesome-tools --locale=zh --title="第 1 期：日常好物"
```

- Published at `/zh/essays/my-note` (or `/zh/weekly/001-awesome-tools`).
- Also remains readable at `/essays/my-note` (and `/weekly/001-awesome-tools`) with a clean original-language notice banner (`editorial.notice.monolingual`) so links never 404.
- Automatically included in `/rss.xml`, `/zh/rss.xml`, and Weekly RSS feeds.

### Option B — Paired Bilingual Editions (`translationKey` + `pnpm translate:content`)

When you want dedicated English & Chinese URLs, `hreflang` SEO links, and separate `/en/rss.xml` vs `/zh/rss.xml` feeds:

1. Generate paired files with matching `translationKey` (default `--locale=both`):
   ```bash
   pnpm new:essay local-first-notes --title="Local-First Notes"
   ```
   **Or** write one language first (e.g. `src/content/weekly/001-picks-zh.mdx`) and auto-generate its translated counterpart later:
   ```bash
   # Uses OPENAI_API_KEY (or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID)
   pnpm translate:content src/content/weekly/001-picks-zh.mdx
   ```
2. Both files share the same `translationKey` in frontmatter, so the topbar `EN / 中` switcher links them directly.
3. Flip `draft: false` and push to `main` (GitHub Actions deploys automatically).

### Importing Weekly Drafts from GitHub Issues

Community and creator submissions arrive via `.github/ISSUE_TEMPLATE/weekly-submission.yml` (auto-labeled `weekly-submission`). After hands-on review, tag selected issues with `weekly-pick` and import them straight into a Weekly draft:

```bash
node scripts/weekly-from-issues.mjs --label=weekly-pick
```

### Weekly Publishing Schedule

- **Canonical release window**: Every **Thursday, 20:00–21:00 UTC+8 (12:00–13:00 UTC)**.
- **Upstream-first rule**: This blog (`jsonlee12138.com`) is the canonical source of truth for _Everyday AI Weekly_ and always publishes **before all other distribution platforms** (which maintain separate adaptation and posting schedules). Publishing ahead gives RSS subscribers first access and lets canonical URLs, OG metadata, and search indexing settle before cross-posting.
- **Timestamp tip**: Prefer explicit timezone timestamps in `publishedAt` (e.g. `"2026-12-24T20:00:00+08:00"`) so RSS `<pubDate>` matches the release window. Merging `draft: false` to `main` deploys immediately via GitHub Actions.

---

## GitHub Actions Auto-Deploy & Cloudflare Secrets

`.github/workflows/ci-deploy.yml` runs full `verify` on every PR and push to `main`, and automatically deploys to Cloudflare Workers on push to `main` once `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set in GitHub repository secrets.

1. **D1 Database & Migrations**:
   ```bash
   pnpm exec wrangler d1 create jsonlee-blog-db
   pnpm exec wrangler d1 execute jsonlee-blog-db --local --file=migrations/0001_initial_schema.sql
   pnpm exec wrangler d1 execute jsonlee-blog-db --remote --file=migrations/0001_initial_schema.sql
   ```
2. **Wrangler Bindings (`wrangler.jsonc`)**:
   - `DB` -> D1 database `jsonlee-blog-db`
   - `AI` -> Cloudflare Workers AI binding
   - `CURSOR_ROOM` -> Durable Object class `CursorRoom`
   - `vars.TURNSTILE_SITE_KEY` -> Public Turnstile widget sitekey
   - `vars.MODERATION_PROVIDER` -> `"workers_ai"`
3. **GitHub OAuth App & Worker Secrets**:
   - Callback URL: `https://jsonlee12138.com/api/auth/callback/github`
   - Worker secrets (`wrangler secret put`): `TURNSTILE_SECRET_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `IP_HASH_SECRET`, `OAUTH_STATE_SECRET`, `EMAIL_ACTION_SECRET`, `OPS_MODERATION_API_KEY`.
