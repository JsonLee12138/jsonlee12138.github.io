# Requirements: Blog CMS + 评论系统

**Defined:** 2026-03-22
**Core Value:** 通过 Payload CMS 管理博客文章，支持读者评论互动

## v1 Requirements

### 基础设施

- [x] **INFRA-01**: Payload CMS 3.0 集成到 Astro 项目
- [x] **INFRA-02**: Neon 数据库连接配置
- [x] **INFRA-03**: Vercel 部署配置 (serverless functions)
- [x] **INFRA-04**: 环境变量管理 (DATABASE_URL, PAYLOAD_SECRET)

### 博客迁移

- [x] **MIGRATE-01**: 将现有 Markdown/MDX 文章迁移到 Payload Posts collection
- [x] **MIGRATE-02**: 保留现有文章 URL 结构 (SEO 友好)
- [x] **MIGRATE-03**: 迁移内容集合 schema 到 Payload (title, description, pubDate, heroImage, category)

### 文章管理 (Payload Admin)

- [x] **ADMIN-01**: Payload Admin UI 可访问 (/admin 路由)
- [x] **ADMIN-02**: Posts Collection 支持 CRUD 操作
- [x] **ADMIN-03**: 草稿/发布状态切换
- [x] **ADMIN-04**: 富文本编辑器 (Lexical) 支持
- [x] **ADMIN-05**: 图片上传到 Vercel Blob 或本地存储

### 前端展示

- [x] **FRONT-01**: 博客列表页从 Payload API 获取数据
- [x] **FRONT-02**: 文章详情页从 Payload API 获取数据
- [x] **FRONT-03**: 草稿文章仅对已登录用户可见
- [x] **FRONT-04**: 保留现有国际化 (en/zh) 支持

### 评论系统

- [x] **COMMENT-01**: Comments Collection 关联 Posts
- [x] **COMMENT-02**: 评论表单组件 (姓名、邮箱、评论内容)
- [x] **COMMENT-03**: 评论提交 API endpoint
- [x] **COMMENT-04**: 评论审核状态 (pending/approved/rejected)
- [x] **COMMENT-05**: 仅显示已审核评论
- [x] **COMMENT-06**: Admin 后台管理评论 (审核、删除)

### i18n 文章支持

- [x] **I18N-01**: Posts Collection 添加 titleEn/titleZh 分离字段
- [x] **I18N-02**: Posts Collection 添加 slugEn/slugZh 分离字段
- [ ] **I18N-03**: 修复 getStaticPaths API 认证问题
- [ ] **I18N-04**: 迁移现有文章数据到双语结构

## v2 Requirements

### 增强功能

- **NOTIF-01**: 新评论邮件通知作者
- **NOTIF-02**: 回复评论功能
- **SPAM-01**: 评论反垃圾 (Akismet 或类似)
- **AUTH-01**: 读者评论需要简单验证 (可选)

## Out of Scope

| Feature | Reason |
|---------|--------|
| 用户注册/登录系统 | 仅作者后台需要认证，读者无需登录 |
| 完整论坛功能 | 用户确认为轻量评论，非论坛系统 |
| 邮件通知 | 首期不做，降低复杂度 |
| 评论回复功能 | v2 扩展 |
| 多作者支持 | 单作者博客 |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| INFRA-01 | Phase 1 | Complete |
| INFRA-02 | Phase 1 | Complete |
| INFRA-03 | Phase 1 | Complete |
| INFRA-04 | Phase 1 | Complete |
| MIGRATE-01 | Phase 2 | Complete |
| MIGRATE-02 | Phase 2 | Complete |
| MIGRATE-03 | Phase 2 | Complete |
| ADMIN-01 | Phase 1 | Complete |
| ADMIN-02 | Phase 1 | Complete |
| ADMIN-03 | Phase 1 | Complete |
| ADMIN-04 | Phase 1 | Complete |
| ADMIN-05 | Phase 1 | Complete |
| FRONT-01 | Phase 3 | Complete |
| FRONT-02 | Phase 3 | Complete |
| FRONT-03 | Phase 3 | Complete |
| FRONT-04 | Phase 3 | Complete |
| COMMENT-01 | Phase 4 | Complete |
| COMMENT-02 | Phase 4 | Complete |
| COMMENT-03 | Phase 4 | Complete |
| COMMENT-04 | Phase 4 | Complete |
| COMMENT-05 | Phase 4 | Complete |
| COMMENT-06 | Phase 4 | Complete |
| I18N-01 | Phase 4.1 | Complete |
| I18N-02 | Phase 4.1 | Complete |
| I18N-03 | Phase 4.1 | In Progress |
| I18N-04 | Phase 4.1 | Pending |

**Coverage:**
- v1 requirements: 26 total (22 original + 4 i18n)
- Mapped to phases: 26
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-22*
*Last updated: 2026-03-22 after initial definition*
