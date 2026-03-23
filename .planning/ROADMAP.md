# Roadmap: Blog CMS + 评论系统

**Created:** 2026-03-22
**Granularity:** Standard (5-8 phases)

---

## Phase Structure

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 0 | Turborepo 迁移 | 创建 Turborepo monorepo 架构，迁移 blog 到 apps/blog | 基础设施准备 | Monorepo 结构可用，turbo 命令执行正常 |
| 1 | 基础设施 | 4/4 | Complete |  |
| 2 | 内容迁移 | 现有 Markdown 迁移到 Payload | MIGRATE-01~03 | 所有文章在 Payload 中可管理 |
| 3 | 前端重构 | Astro 页面从 Payload API 获取数据 | FRONT-01~04 | 博客页面正常显示，保留 SEO |
| 4 | 评论系统 | 实现评论功能 | COMMENT-01~06 | 读者可提交评论，后台可审核 |
| 4.1 | i18n 文章数据修复 | Posts Collection 支持双语，修复 404 问题 | I18N-01~04 | 中英文文章独立管理，静态生成正常 |

---

## Phase Details

### Phase 0: Turborepo 迁移

**Goal:** 创建 Turborepo monorepo 架构，将当前 Astro 博客移入 apps/blog，并创建共享包 @repo/tsconfig、@repo/eslint-config、@repo/utils

**Requirements:**
- 基础设施准备 (Phase 0 prerequisite)

**Plans:**
- [x] 00-01-PLAN.md — 创建 Turborepo 根配置，迁移 blog 到 apps/blog (COMPLETE)
- [x] 00-02-PLAN.md — 创建共享包 @repo/tsconfig 和 @repo/eslint-config (COMPLETE)
- [x] 00-03-PLAN.md — 创建 @repo/utils 并迁移 i18n 工具 (COMPLETE)

**Success Criteria:**
1. `pnpm install` 在根目录成功
2. `turbo run dev` 和 `turbo run build` 命令可用
3. apps/blog 包含原博客所有源码
4. @repo/tsconfig、@repo/eslint-config、@repo/utils 包可用
5. apps/blog 成功使用共享包

---

### Phase 1: 基础设施

**Goal:** 搭建 Payload CMS 基础架构，可在 Vercel 部署

**Requirements:**
- INFRA-01: Payload CMS 3.0 集成到 Astro 项目
- INFRA-02: Neon 数据库连接配置
- INFRA-03: Vercel 部署配置 (serverless functions)
- INFRA-04: 环境变量管理 (DATABASE_URL, PAYLOAD_SECRET)
- ADMIN-01: Payload Admin UI 可访问 (/admin 路由)
- ADMIN-02: Posts Collection 支持 CRUD 操作
- ADMIN-03: 草稿/发布状态切换
- ADMIN-04: 富文本编辑器 (Lexical) 支持
- ADMIN-05: 图片上传到 Vercel Blob 或本地存储

**Plans:** 4/4 plans executed
- [x] 01-01-PLAN.md — 安装 Payload CMS 3.0，创建 Posts 和 Media collections
- [x] 01-02-PLAN.md — 配置 PostgreSQL 数据库和环境变量
- [x] 01-03-PLAN.md — 集成 Astro 和 CMS，配置 /admin 路由和认证
- [x] 01-04-PLAN.md — 配置 Next.js 和 Vercel 部署配置

**Success Criteria:**
1. `npm run dev` 后可访问 /admin 后台
2. 可在后台创建、编辑、发布文章
3. 草稿/发布状态可切换
4. 可上传图片
5. `npm run build` 成功，部署到 Vercel 后 admin 可访问

---

### Phase 2: 内容迁移

**Goal:** 将现有 Markdown/MDX 文章迁移到 Payload CMS

**Requirements:**
- MIGRATE-01: 将现有 Markdown/MDX 文章迁移到 Payload Posts collection
- MIGRATE-02: 保留现有文章 URL 结构 (SEO 友好)
- MIGRATE-03: 迁移内容集合 schema 到 Payload (title, description, pubDate, heroImage, category)

**Plans:** 3/3 plans complete
- [x] 02-01-PLAN.md — 创建 Categories Collection 与 i18n 支持，更新 Posts schema 添加 category 关系 (COMPLETE)
- [x] 02-02-PLAN.md — 创建分类 seeding 脚本，预置 tech/project/life 三个分类 (COMPLETE)
- [x] 02-03-PLAN.md — 创建 Markdown→Payload 迁移脚本，实现 frontmatter 映射和 Lexical 转换 (COMPLETE)

**Success Criteria:**
1. 现有所有文章在 Payload 中可管理
2. 文章 URL 保持不变 (如 `/zh/blog/[slug]`)
3. Frontmatter 字段映射到 Payload schema
4. 迁移脚本可重复运行

---

### Phase 3: 前端重构

**Goal:** Astro 页面从 Payload API 获取数据，替代 Content Collections

**Requirements:**
- FRONT-01: 博客列表页从 Payload API 获取数据
- FRONT-02: 文章详情页从 Payload API 获取数据
- FRONT-03: 草稿文章仅对已登录用户可见
- FRONT-04: 保留现有国际化 (en/zh) 支持

**Plans:** 4/4 complete

Plans:
- [x] 03-01-PLAN.md — Create Payload API client utility and TypeScript types (COMPLETE)
- [x] 03-02-PLAN.md — Update blog list page to fetch from Payload API (COMPLETE)
- [x] 03-03-PLAN.md — Update article detail page to fetch from Payload API (COMPLETE)
- [x] 03-04-PLAN.md — Implement draft post visibility for logged-in users (COMPLETE)

**Success Criteria:**
1. 博客列表页正常显示文章列表
2. 文章详情页正常显示内容
3. 草稿文章不公开显示
4. /zh 和 /en 路由都正常工作

---

### Phase 4: 评论系统

**Goal:** 实现文章评论功能

**Requirements:**
- COMMENT-01: Comments Collection 关联 Posts
- COMMENT-02: 评论表单组件 (姓名、邮箱、评论内容)
- COMMENT-03: 评论提交 API endpoint
- COMMENT-04: 评论审核状态 (pending/approved/rejected)
- COMMENT-05: 仅显示已审核评论
- COMMENT-06: Admin 后台管理评论 (审核、删除)

**Plans:** 3/4 plans complete
- [x] 04-01-PLAN.md — Create Comments Collection with post relationship and status workflow (COMPLETE)
- [x] 04-02-PLAN.md — Create comment form component and submission API endpoint (COMPLETE)
- [x] 04-03-PLAN.md — Create comment display component and API client function
- [x] 04-04-PLAN.md — Configure Payload Admin UI for comment management (COMPLETE)

**Success Criteria:**
1. 文章详情页显示评论表单
2. 用户可提交评论
3. 新评论状态为 pending
4. Admin 后台可审核/删除评论
5. 仅 approved 评论在前端显示

---

### Phase 4.1: i18n 文章数据修复

**Goal:** Posts Collection 支持中英文双语，修复文章 404 问题

**Requirements:**
- I18N-01: Posts Collection 添加 titleEn/titleZh 分离字段
- I18N-02: Posts Collection 添加 slugEn/slugZh 分离字段
- I18N-03: 修复 getStaticPaths API 认证问题
- I18N-04: 迁移现有文章数据到双语结构

**Plans:** 4/4 plans complete
- [x] 04.1-01-PLAN.md — Update Posts Collection schema for i18n (COMPLETE)
- [x] 04.1-02-PLAN.md — Update API client and types for bilingual fields (Wave 1, COMPLETE)
- [x] 04.1-03-PLAN.md — Update article pages for locale-specific slug lookup (Wave 2, COMPLETE)
- [x] 04.1-04-PLAN.md — Migrate existing article data to bilingual structure (Wave 2, COMPLETE)

**Success Criteria:**
1. Posts Collection 有独立的英文和中文字段
2. 每个语言有独立的 slug (first-post-zh / first-post-en)
3. /en/blog 和 /zh/blog 都能正确生成静态路径
4. 文章详情不再返回 404

---

## Coverage Summary

- **Total Phases:** 5 (including Phase 0)
- **Total Requirements:** 22
- **Coverage:** 100%

---
*Last updated: 2026-03-23 after Phase 4 planning*
