# Phase 0: Turborepo Monorepo 架构 - Context

**Gathered:** 2026-03-22
**Status:** Ready for planning

<domain>
## Phase Boundary

创建 Turborepo monorepo 架构，将当前 Astro 博客移入 `apps/blog`，并为后续 Payload CMS (`apps/cms`) 预留位置。包含共享包 (`@repo/eslint-config`, `@repo/tsconfig`, `@repo/utils`)。迁移策略为增量方式，两个应用都部署到 Vercel。

</domain>

<decisions>
## Implementation Decisions

### Monorepo 结构
- **D-01:** 标准 apps/ + packages/ 结构
- **D-02:** `apps/blog` — 当前 Astro 博客（前端展示）
- **D-03:** `apps/cms` — 预留位置，后续创建（Astro + Payload CMS）
- **D-04:** 共享包使用 `@repo/` scope 命名

### 共享包设计
- **D-05:** `@repo/eslint-config` — 使用 eslint-config skills，统一 lint 规则
- **D-06:** `@repo/tsconfig` — 基础 TypeScript 配置，供 apps extends
- **D-07:** `@repo/utils` — 共享工具函数，使用 tsdown 打包为 ESM
- **D-08:** 不共享 UI 组件（blog 和 cms 设计独立）

### Turborepo 配置
- **D-09:** 使用 `turbo run` 前缀（非 `turbo` 简写）
- **D-10:** 构建输出缓存：`dist/**`（Astro 输出目录）
- **D-11:** 不配置远程缓存（首期使用本地缓存）
- **D-12:** `dev` 任务支持同时启动多个 apps

### 应用通信
- **D-13:** Blog 通过 API 调用 CMS 获取数据（非直接数据库访问）
- **D-14:** 清晰的边界：cms 提供 API，blog 消费 API

### 迁移策略
- **D-15:** 增量迁移 — 先结构，后迁移 blog，再创建 cms
- **D-16:** 保持现有博客功能不变（SEO、国际化等）

### 部署方式
- **D-17:** 优先部署到同一 Vercel 项目（同域名不同路由）
- **D-18:** 如不可行，则分开部署（cms 独立子域名）
- **D-19:** 都使用 Vercel 免费层

### Claude's Discretion
- 具体目录命名（如 `utils` vs `shared-utils`）
- tsdown 配置细节（输出格式、sourcemap 等）
- eslint-config 的具体规则集
- monorepo 工具选择（pnpm workspace vs npm workspace）

</decisions>

<specifics>
## Specific Ideas

- "共享包要精简，只共享真正需要的配置和工具"
- "tsdown 打包要生成 ESM 格式，兼容 Astro"
- "eslint-config 使用 antfu 的配置作为基础"

</specifics>

<canonical_refs>
## Canonical References

### Turborepo 配置
- `.claude/skills/turborepo/SKILL.md` — Turborepo 最佳实践，任务配置，缓存策略
- `.claude/skills/turborepo/references/best-practices/structure.md` — Monorepo 结构设计
- `.claude/skills/turborepo/references/configuration/tasks.md` — dependsOn, outputs, env 配置

### ESLint 配置
- `.claude/skills/eslint-config/skill.md` — eslint-config 技能，antfu 配置使用

### Tsdown 打包
- `.claude/skills/tsdown/skill.md` — Tsdown 打包配置，TypeScript 库构建

### 项目需求
- `.planning/PROJECT.md` — 项目整体目标，Blog CMS + 评论系统
- `.planning/REQUIREMENTS.md` — 需求列表，约束条件

</canonical_refs>

<code_context>
## Existing Code Insights

### 可复用资产
- **src/i18n/** — 国际化配置，可提取为 `@repo/utils` 的一部分
- **src/components/** — Astro/React 组件，暂时保留在 blog app 内
- **uno.config.ts** — UnoCSS 配置，未来可考虑共享
- **eslint.config.js** — 当前 ESLint 配置，迁移到 `@repo/eslint-config`

###  established Patterns
- **Astro Island 架构** — 前端零 JavaScript 输出，需保持
- **国际化 (en/zh)** — 路由结构 `/[locale]/`，需保持
- **Content Collections** — 当前使用 Markdown/MDX，后续迁移到 Payload

### 集成点
- **Vercel 部署** — 当前部署到 GitHub Pages，需迁移到 Vercel
- **Payload CMS** — 后续创建，需预留 API 接口

</code_context>

<deferred>
## Deferred Ideas

- **UI 组件共享** — 如果 blog 和 cms 需要相同设计，再提取 `@repo/ui`
- **远程缓存** — 后续根据团队规模决定是否配置 Vercel Remote Cache
- **自动化测试** — 后续为共享包添加测试
- **CI/CD 优化** — 使用 `--affected` 只构建变化的包

</deferred>

---

*Phase: 00-turborepo-migration*
*Context gathered: 2026-03-22*
