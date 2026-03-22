---
phase: 01-infrastructure
plan: 04
subsystem: deployment
tags: [vercel, nextjs, serverless, deployment-config]
dependency_graph:
  requires: [01-01, 01-02]
  provides: [deployment-infrastructure]
  affects: [01-03]
tech_stack:
  added:
    - "@vercel/next"
    - "@vercel/static-build"
  patterns:
    - serverless deployment
    - monorepo routing
key_files:
  created:
    - path: apps/cms/next.config.ts
      purpose: Next.js configuration for Payload CMS serverless deployment
    - path: vercel.json
      purpose: Vercel deployment configuration with routing rules
  modified: []
decisions:
  - "Used output: 'standalone' for serverless deployment on Vercel"
  - "Configured /admin/* rewrite to route to Payload CMS admin UI"
  - "Set functions.maxDuration to 60 seconds for Payload operations"
  - "Used @vercel/next for CMS app and @vercel/static-build for Astro blog"
metrics:
  duration: PT0H
  completed: "2026-03-22T00:00:00Z"
---

# Phase 01 Plan 04: Vercel Deployment Configuration Summary

Deployed Payload CMS on Vercel with serverless functions and configured monorepo routing for both Astro blog and Next.js CMS apps.

## What Was Built

### Next.js Configuration (apps/cms/next.config.ts)

Configured Next.js for Payload CMS with:
- `output: 'standalone'` for serverless deployment
- `typescript.ignoreBuildErrors: true` to allow Payload type generation at build time
- `images.loader: 'default'` for Vercel Image Optimization
- Server Actions enabled with 10mb body size limit
- Environment variables: PAYLOAD_SECRET, DATABASE_URL, PAYLOAD_PUBLIC_SERVER_URL
- webpack alias for sharp (required by Payload)
- Transpilation of Payload CMS packages

### Vercel Configuration (vercel.json)

Created deployment configuration with:
- **Builds:**
  - `apps/cms` using `@vercel/next` builder
  - `apps/blog` using `@vercel/static-build` builder
- **Rewrites:**
  - `/admin/*` → `apps/cms/admin/*` (Payload CMS admin UI)
  - `/api/cms/*` → `apps/cms/api/*` (CMS API routes)
  - `/*` → `apps/blog/*` (fallback to Astro blog)
- **Functions:** `maxDuration: 60` seconds for serverless function execution
- **Environment:** References to Vercel environment variables (@payload-secret, @database-url, @payload-public-server-url)

## Verification Results

| Criteria | Status |
|----------|--------|
| apps/cms/next.config.ts exports serverless config | Done |
| vercel.json routes /admin/* to CMS app | Done |
| vercel.json routes /* to Astro blog (fallback) | Done |
| vercel.json contains functions.maxDuration setting | Done |
| Human verified configuration | Approved |

## Deviations from Plan

None - plan executed exactly as written.

## Commits

- `2e0be6f` feat(01-infrastructure-04): configure Next.js for Payload CMS
- `549e1e1` feat(01-infrastructure-04): add Vercel deployment configuration

## Known Stubs

None.

## Requirements Satisfied

- **INFRA-03:** Vercel deployment configuration enables serverless functions
