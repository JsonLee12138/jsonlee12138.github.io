# Blog CMS + 评论系统

## What This Is

一个基于 Astro + Payload CMS 的博客平台，带有轻量评论系统。使用 Vercel 免费层托管，PostgreSQL 数据库，支持文章管理、草稿预览和用户评论功能。

## Core Value

用户（作者）可以通过可视化后台管理博客文章，读者可以在文章下方发表评论进行互动。

## Requirements

### Validated

- [x] **Monorepo 架构** — Turborepo + pnpm workspace 建立，apps/blog + 3 个共享包 (@repo/tsconfig, @repo/eslint-config, @repo/utils)
- [x] **Payload CMS API 集成** — 类型安全的 API 客户端，支持获取已发布/草稿文章
- [x] **博客列表页** — 从 Payload CMS 获取并展示文章列表
- [x] **文章详情页** — 支持 Lexical 富文本渲染
- [x] **草稿预览** — 仅登录用户可查看草稿，带视觉标识
- [x] **评论系统** — Comments Collection + 评论表单 + 提交 API + 评论显示
- [x] **评论审核** — Admin 后台可审核/删除评论（pending/approved/rejected 状态流转）

### Active

- [ ] **博客迁移**：将现有 Markdown/MDX 文章迁移到 Payload CMS
- [ ] **文章管理**：通过 Payload 后台创建/编辑/发布文章
- [ ] **草稿系统**：支持草稿保存和预览
- [ ] **媒体管理**：上传图片到 Vercel Blob 或本地存储

### Out of Scope

- **用户注册/登录** — 仅作者后台需要认证，读者评论无需登录（可考虑简单验证）
- **完整论坛功能** — 仅限文章评论，不做板块/主题系统
- **邮件通知** — 首期不做，后续可扩展

## Context

**现有技术栈:**
- Astro 5.17.1 + React 18
- UnoCSS (Tailwind v4 兼容)
- 国际化 (en/zh)
- 部署目标：GitHub Pages → 迁移到 Vercel

**部署环境:**
- Vercel 免费层 (Serverless Functions)
- Neon (免费 0.5GB 存储，serverless PostgreSQL)
- Vercel Blob (免费 1GB 媒体存储，可选)

## Constraints

- **[托管]**: 必须使用 Vercel 免费层 — 0 成本要求
- **[数据库]**: PostgreSQL (Neon) — 用户指定
- **[架构]**: 保持现有 Astro Island 架构 — 前端零 JavaScript 输出优势不变
- **[国际化]**: 保留 en/zh 多语言支持 — 现有功能

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Payload CMS vs Strapi | Payload 开源版包含版本控制，Strapi 社区版缺少此功能；Payload 更轻量适合 Serverless | 选择 Payload CMS 3.0 |
| Vercel 托管 | 免费层包含 Serverless Functions，0 成本满足要求 | 部署方案确定 |
| Neon vs Vercel PG | Vercel 改变策略，Neon 提供 serverless PostgreSQL 免费层 (0.5GB) | 数据库方案确定 |
| 轻量评论 vs 完整论坛 | 用户确认只需要文章评论功能，不做论坛系统 | 范围界定 |

## Evolution

本文件在整个项目生命周期中演进。

**每个阶段完成后:**
1. 验证的需求 → 移至 Validated
2. 新需求出现 → 添加至 Active
3. 范围调整 → 更新 Out of Scope 并说明原因
4. 新决策 → 添加至 Key Decisions

---
*Last updated: 2026-03-23 after Phase 04 (Comment System) completion - Milestone v1.0 complete*
