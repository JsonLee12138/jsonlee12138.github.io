# 个人大本营 `blog`（`jsonlee12138.com`）完全重构产品需求文档（PRD）

| 字段 | 内容 |
| --- | --- |
| **文档版本** | `v1.0`（Phase 1–3 全量基线） |
| **编写日期** | `2026-12-04` |
| **产品归属** | JsonLee（个人大本营 · `https://jsonlee12138.com`） |
| **Linear Project** | `blog`（ID: `6a16010a-6ba5-4ed2-bd38-c2849ef1c4da` · Team `JSO` · [Project Link](https://linear.app/jsonlee/project/blog-f13e6420c5d7)） |
| **本地代码仓库** | `/Users/jsonlee/Projects/Web/blog`（远端：`https://github.com/JsonLee12138/jsonlee12138.github.io.git`） |
| **工程基建参考** | `/Users/jsonlee/Projects/ruum-site`（`vp+` Vite+ / Astro 7 / React 19 / UnoCSS / `@astrojs/cloudflare`） |
| **作者 / 下游流转** | `product-manager` → `task-planner` + `arch-redteam` |

---

## 1. Executive Summary（执行摘要）

我们将彻底推倒重构 `https://jsonlee12138.com`，将其从运维笨重、SEO 受损的旧版 `Payload CMS + Next.js + Neon Postgres + Turborepo` 模板站，升级为**面向海内外开发者与普通大众的「日常 AI（Everyday AI）」个人大本营**。新站点基于 **`vp+`（Vite+ v1.8.0）+ Astro 7 + React 19 + Cloudflare Workers（D1 + Durable Objects + Resend）** 单仓直出，以纯 Git Markdown/MDX 驱动 `Products`（自研产品家族）、`Weekly`（日常 AI 好物周刊）与 `Essays`（思考与构建日志）三大栏目，原生静态/边缘直出 `/`（默认英文）与 `/zh`（完整中文）；在体验上融合 **80/90 年代个人电脑 CRT 开机仪式**、**钢琴镜面黑（Glossy Mirror Black）视觉系统**与 **实时多人自定义虚拟光标（Live Multiplayer Cursors）**；在运营上彻底取消 `/admin` 后台，采用 **D1（RFC 9562 UUID v7 跨库可迁移 Schema）+ GitHub Discussions 边缘聚合融合评论流 + 云端 7×24 AI/ADK 审核 + Resend HMAC-SHA256 邮箱一键审批与 Headless API**，实现近乎零运维成本、国内直连可用、未来可平滑迁移至 PostgreSQL 的长期数字资产底座。

### 1.1 叙事主线与精神隐喻

- **核心理念宣言**：
  > *"AI shouldn't exist to replace people at work — it should quietly serve everyone in everyday life."*
  > （「AI 不该只是为了在职场上替代人类——它应当安静地服务每个人的日常生活。」）
- **精神隐喻**：20 世纪 80/90 年代个人电脑（PC）开机声与 CRT 萤光第一次把算力从大型机交到普通人手中；今天访客穿过一束 2 秒的复古 CRT 开机微光，步入一面清澈透亮的**钢琴镜面黑数字客厅**，与来自各地的在线访客光标一同浏览自研软件与日常 AI 好物。

### 1.2 已锁定不可妥协架构约束（Hard Invariants）

| 约束域 | 锁定方案（严禁擅自更改） |
| --- | --- |
| **仓库演进** | Phase 1 编码前先打 `archive/v1` 分支与 tag 留底，原地清空旧 `apps/cms`、`apps/blog`、`turbo.json`、`vercel.json` 推倒重构（旧库仅含 Astro 默认示例文章，无迁移需求）。 |
| **语言与路由** | `/` 默认英文、`/zh` 完整中文，静态/边缘直出，彻底废除旧版根路径 JS 跳转；首页/导航/`Products` 严格双语，`Weekly`/`Essays` 允许单语独立发布或附带译文；**多语言治理接入 [`x18n`](https://github.com/x18n-dev/x18n)**（`@x18n/cli` 纳入 CI 门禁 + `@x18n/devtools` + 标准 JSON/YAML locale 目录）。 |
| **内容存储** | 纯 Git Markdown/MDX（Astro Content Collections），彻底砍掉 Payload CMS + Next.js + Neon Postgres；好软件投稿统一走 GitHub Issues / Discussions。 |
| **视觉与交互** | 钢琴镜面黑（拒绝发灰发雾磨砂黑）+ 浅色阅读模式切换；约 2 秒 80/90s CRT 开机动画（可跳过、`sessionStorage` 防重播、页脚 `Replay Boot`、爬虫与 `prefers-reduced-motion` 自动跳过）；Phase 1 纯代码镜面光效 + 预留 Rive `.riv` / Blender 视频序列帧标准插槽；文章内页保持 `antfu.me` 级安静阅读。 |
| **实时光标** | Cloudflare Durable Objects + WebSocket Hibernation + Astro View Transitions 跨页不断连；可自选样式/颜色/昵称/一键隐藏；区域感知标签；同屏上限 6~8 个；在线少于 5~6 人时以 5~6 个自然模拟/匿名历史轨迹兜底。 |
| **评论与审核** | 零 `/admin` 页面；Cloudflare Turnstile 防刷；免登录匿名评论（进审核）+ GitHub/Google 可选登录（不接微信/抖音）；D1 与 GitHub Discussions 边缘代理缓存融合渲染（带 `via GitHub` 标识）；云端 7×24 AI 审核并预留标准 **ADK HTTP 契约**（`APPROVE`/`NEED_HUMAN`/`REJECT`，异常降级 `pending`）；Resend HMAC-SHA256 一次性签名邮件审批 + Headless 审核 API。 |
| **工程与数据库** | 统一采用 **`vp+`（Vite+ v1.8.0，`vp create`）**，淘汰 Turborepo/ESLint/Prettier；运行时栈 **Astro 7 + React 19 + Cloudflare Workers**；D1 所有核心业务表主键 `id` 强制采用 **RFC 9562 UUID v7**，表结构/字段/索引保持 **ANSI-SQL 跨库可迁移友好**（面向未来平滑迁移至 PostgreSQL 或分库）。 |

---

## 2. Problem Statement & Legacy Audit（问题定义与旧站审计）

### 2.1 旧版代码库只读审计事实（`/Users/jsonlee/Projects/Web/blog`）

通过只读审计现有仓库，确认以下客观现状：
1. **过重技术栈与维护负债**：仓库为 `pnpm + Turborepo` Monorepo，包含 `apps/cms`（Next.js 15 + Payload CMS 3.80 + Lexical + Neon Postgres）与 `apps/blog`（Astro 5 + React 18 + Three.js + Framer Motion），并依赖 `vercel.json` 维护复杂路由重写。
2. **根路径 SEO 损伤**：`apps/blog/src/pages/index.astro` 采用客户端 `<script>` 读取 `navigator.language` 并执行 `window.location.replace('/en' | '/zh')`，导致搜索引擎抓取根域名 `/` 时无法直出首屏语义内容，且造成白屏跳转延迟。
3. **零真实历史内容**：`apps/blog/src/consts.ts` 仍为模板默认值（`Astro Blog` / `Welcome to my website!`），`src/content/blog/` 仅含 4 篇官方 starter 示例文件（`first-post.md` 等），无须保留或迁移任何历史文章。

### 2.2 核心用户与运营痛点

| 维度 | 当前痛点 | 业务与体验后果 |
| --- | --- | --- |
| **品牌与入口割裂** | 缺少统一大本营承接 GitHub（`JsonLee12138`）、X（`@json_lee12138`）及多个自研工具（`Ruum`、`Tuulik`、`Lernstoff`、`Jolio` 等）的共同理念。 | 访客只看到零散仓库，无法感知「让 AI 安静服务日常生活」的产品矩阵与长期思考。 |
| **大众内容与写作摩擦** | Payload CMS + 数据库托管链路重，不适配 Git 工作流与未来 AI Agent 自动采集/起草 PR 的协作模式。 | 更新周刊与文章成本高，难以持续高频产出。 |
| **国内评论断连与视觉割裂** | 纯 Giscus iframe 在中国大陆经常无法加载，且第三方 iframe 破坏全站钢琴镜面黑视觉统一性；若自建后台又会带来 `/admin` 维护和安全暴露面。 | 大陆读者无法参与讨论，博主需要维护额外的管理后台或忍受垃圾评论。 |
| **扩展与迁移隐患** | 若直接在 SQLite/D1 中使用自增整型主键或方言特性，未来体量增长迁移至 PostgreSQL 或多库合并时将面临主键冲突与 SQL 重写风险。 | 数据库选型锁死，后期演进成本陡增。 |

---

## 3. Target Users, Proto-Personas & JTBD（目标用户画像与待办任务）

### 3.1 目标用户画像（Proto-Personas）

#### Primary Persona A：日常好奇探索者（Everyday Tech-Curious Reader）
- **背景**：中国大陆与海外对 AI 和效率工具有兴趣的普通用户、知识工作者、独立创作者，非重度基础设施工程师。
- **入口**：X（`@json_lee12138`）、RSS 阅读器、搜索引擎、朋友转发的周刊单篇链接。
- **核心诉求**：不需要翻墙折腾复杂配置，即可快速读懂「有哪些真正好用、能立刻用在日常生活里的 AI 工具与软件」，并顺手留下一句真实反馈或使用体验。
- **核心痛点**：大量 AI 资讯制造焦虑或堆砌营销软文；许多海外独立博客在中国大陆评论区加载失败或强制 GitHub 登录。

#### Primary Persona B：开发者与开源同行（Indie Builder & OSS Peer）
- **背景**：来自 GitHub、Hacker News、X 的工程师、开源作者与独立开发者。
- **入口**：GitHub Profile Website、项目 README 链接（`Ruum`、`Tuulik`、`Lernstoff` 等）。
- **核心诉求**：欣赏有灵魂的工程品味与视觉细节；快速了解 JsonLee 正在构建哪些产品、背后的技术与产品哲学；直接用 GitHub 账号参与技术探讨，或通过 GitHub Issues/Discussions 推荐自己打磨的好软件。
- **核心痛点**：千篇一律的模板博客缺乏记忆点；找不到统一的产品家族展厅与投稿渠道。

#### Secondary Persona C：博主本人与未来协作 Agent（Owner & Ops/Editorial Agents）
- **背景**：JsonLee（维护站点与内容）以及未来负责采集周刊素材、起草 PR、阅读审批邮件的自动化 Agent。
- **核心诉求**：纯 Git Markdown/MDX 发布；零 `/admin` 运维负担；AI 在云端 7×24 过滤 90%+ 正常与垃圾评论，仅在边界案例发一封带一键操作按钮的邮件到收件箱，同时留出 Headless API 让未来运营 Bot 接管。

### 3.2 Jobs-to-be-Done（JTBD）矩阵

| 角色 | 情境（When） | 动机（I want to） | 预期成果（So I can） |
| --- | --- | --- | --- |
| 日常读者 | 我想找真正能帮我省心过日子的软件/AI 工具 | 订阅干净、有实测评价的 `Weekly` 并通过中/英文直达阅读 | 不被 AI 焦虑裹挟，每周轻松发现 3~5 个顺手好工具 |
| 日常读者 | 读完周刊或文章后想提问或补充亲测心得 | 免登录或一键 Google/GitHub 登录直接在原站评论区发言，且国内能看到完整讨论 | 无门槛参与交流，不被 GitHub 网络阻断或登录墙劝退 |
| 开源同行 | 从 GitHub/X 点进 `jsonlee12138.com` | 直观感受到博主独特的审美趣味与产品矩阵（真实截图 + 精致动效 + 互动客厅氛围） | 建立深刻记忆点，试用自研软件并关注长期动态 |
| 博主/Agent | 准备发布新一期 `Weekly` 或审核新评论 | 通过 Git PR 发布标准化 MDX，并在邮箱一键审批或由云端 AI/ADK 自动处置 | 将 95% 精力放在造物与写作，零后台运维焦虑 |

---

## 4. Strategic Context & Competitive Snapshot（战略背景与竞品参考）

### 4.1 竞品与标杆对照矩阵

| 标杆对象 | 我们吸收的精华 | 我们刻意规避的局限 | 本站差异化合成 |
| --- | --- | --- | --- |
| **`antfu.me`** | 暗黑安静阅读体验、克制的排版节奏、个人创造者清晰的作品与博客脉络。 | 偏极简文本流，缺少硬件开机仪式感与展厅级作品陈列层次。 | **动静分层**：文章/周刊内页对标 `antfu.me` 的绝对安静，首页与 `Products` 展厅引入光学镜面高光与艺廊层级。 |
| **`Shopify Editions Winter '26`** | 雕塑感 Display Serif 标题与利落 Sans/Mono 的强对比排版、画廊式沉浸展示。 | 重交互营销页过重，不适合长期高频周刊与长文深度阅读。 | 仅在首页 Hero 与 `Products` 采用艺廊级视觉张力，全站严格受控于静态优先与性能预算。 |
| **阮一峰《科技爱好者周刊》** | 固定期号（`#01`, `#02`）、面向大众筛选实用工具与好物、GitHub Issues 开放投稿、强 RSS 生态。 | 纯传统静态博客界面缺乏产品展示与现代双语/互动体验。 | 聚焦「日常 AI 好物」，融合结构化好物元数据卡、Agent 友好 MDX 模板与独立 Weekly RSS 源。 |
| **常规静态站 + Giscus** | 零数据库、与 GitHub Discussions 天然互通。 | 中国大陆 iframe 频繁白屏/加载失败、不支持免登录普通读者评论、iframe 割裂暗黑镜面 UI。 | **Worker 边缘代理缓存 GitHub Discussions + D1 站内评论融合渲染**，兼得国内可达性、免登录包容性与统一视觉。 |

---

## 5. Information Architecture, i18n Routing & Content Model（信息架构、双语路由与内容模型）

### 5.1 URL 路由与双语策略（彻底废除根路径 JS 跳转）

- **默认英文（无前缀）**：`/`、`/products`、`/products/[slug]`、`/weekly`、`/weekly/[slug]`、`/essays`、`/essays/[slug]`、`/about`（可选或融入首页宣言）
- **完整中文（`/zh` 前缀）**：`/zh`、`/zh/products`、`/zh/products/[slug]`、`/zh/weekly`、`/zh/weekly/[slug]`、`/zh/essays`、`/zh/essays/[slug]`
- **SEO 硬约束**：
  - 访问 `/` 直接以 HTTP 200 返回完整英文 HTML（含完整语义内容、`lang="en"`、`<link rel="canonical">` 与 `<link rel="alternate" hreflang="en" | "zh" | "x-default">`），**严禁任何自动 JS 重定向**。
  - 访问 `/zh` 直接以 HTTP 200 返回完整中文 HTML（`lang="zh-CN"`）。
  - 导航栏提供显式语言切换按钮（`EN / 中文`）：
    - 在首页、栏目列表页与 `Products` 页，精确切换到对应语言的等价路由。
    - 在 `Weekly` / `Essays` 单篇详情页：若存在关联译文（同 `translationKey`），跳转至对应语言文章；若当前为单语独立发布文章，则优雅提示并跳转至目标语言的栏目列表页（同时正文顶部展示语言徽标与「阅读原语言」提示，绝不返回 404）。

### 5.2 双语内容强制策略表与 `x18n` 多语言治理规范

站点多语言治理统一采用 **[`x18n`](https://github.com/x18n-dev/x18n)**（框架无关的通用 i18n 治理、检查、DevTools 与 Agent 翻译工具集，支持 Astro / React 及 45+ 预设，提供缺键/未用键/占位符一致性/过期翻译检测与 `--json` Agent 输出；注：`x18n` 为治理工具链，并非独立运行时渲染库）：
1. **标准 locale 资源格式**：全站 UI、导航、页脚、光标面板与评论区的双语资源采用 `x18n` 原生识别的标准 **JSON / YAML locale 目录结构**，搭配与 `x18n` 兼容的 Astro 7 + React 19 轻量运行时方案（具体运行时选型交由下游 `task-planner` 敲定）。
2. **工具链与 CI 门禁接入**：接入 **`@x18n/cli`**（将 `x18n check` 纳入 `vp+` CI 质量门禁，严格拦截缺键、未用键、占位符不一致与源文变更后的过期翻译）及 **`@x18n/devtools`**（本地 Vite DevTools 可视化双语管理），并支持通过 `x18n` 的 `--json` 输出供未来 Agent 辅助双语维护。

| 页面 / 栏目 | 双语要求 | 说明 |
| --- | --- | --- |
| 全站导航、页脚、光标面板、评论区 UI | **严格双语（EN + ZH）** | 采用 `x18n` 标准 JSON/YAML locale 资源管理并由 `x18n check` 门禁守护，无硬编码裸字符串。 |
| 首页（Hero 宣言、精选产品、最新周刊/日志） | **严格双语（EN + ZH）** | 英文与中文各自独立自然表达，非生硬机翻。 |
| `/products`（自研产品展厅与详情） | **严格双语（EN + ZH）** | 每个产品维护 `en` 与 `zh` 双语内容或结构化双语字段。 |
| `/weekly`（日常 AI 好物周刊） | **单语自由发布 / 可选译文** | 支持仅发中文或仅发英文；列表页默认优先展示当前语言文章，并提供「显示全部语言」轻量筛选（或显式语言标签），绝不强迫每期双语手翻。 |
| `/essays`（思考与构建日志） | **单语自由发布 / 可选译文** | 同 `Weekly`；通过可选 `translationKey` 关联双语版本。 |

### 5.3 纯 Git Markdown/MDX 内容模型（Astro Content Collections）

#### Collection 1：`products`（`src/content/products/{en,zh}/<slug>.mdx`）
- **定位**：结构化展示 JsonLee 自研软件矩阵。首批核心产品矩阵包括：
  - **`Ruum`**：跨平台 Treemap 磁盘分析与安全清理伴侣（macOS / Linux / Windows，GPUI + AI 清理助手 + MCP Server，官网 `ruum.jsonlee12138.com`）。
  - **`Tuulik`（风铃）**：隐私优先、静默常驻的跨平台 AI 邮箱客户端与纯 Rust 无头守护进程（Tauri v2 + 风铃三级通知 + 规则蒸馏 + MCP）。
  - **`Lernstoff`（`lernstoff-wiki`）**：面向 Obsidian 与 AI Coding Agents 的本地优先认知选择性笔记引擎与 MCP 记忆服务端（3 阶段海马体新颖度门控 + 零云端 API 依赖）。
  - **`Jolio`** 🔶 `[ASSUMPTION]`：自研轻量桌面/前端组件与设计体系（需在 Phase 1 内容录入前由主人确认公开定位文案、真实暗色截图与外链 URL）。
- **Frontmatter Schema**：
  ```ts
  {
    slug: string;                // 跨语言稳定标识，如 "ruum"
    locale: "en" | "zh";
    name: string;                // 产品名
    tagline: string;             // 一句话价值主张
    status: "released" | "beta" | "building" | "archived";
    order: number;               // 展厅排序权重
    featured: boolean;           // 是否在首页精选露出
    category: string;            // 如 "Desktop Utility" / "Everyday AI" / "Knowledge"
    platforms: string[];         // ["macOS", "Linux", "Windows", "CLI", "MCP"]
    links: {
      website?: string;
      github?: string;
      download?: string;
      docs?: string;
    };
    screenshotDark: string;      // 必填：真实暗色产品截图路径（严禁假封面/占位图）
    screenshotLight?: string;    // 可选：浅色模式截图（未提供时优雅衬底展示暗色截图）
    visualSlot?: {               // 动效扩展标准插槽（Phase 1 纯代码高光，后续无缝接入素材）
      type: "css-specular" | "rive" | "video-sequence";
      src?: string;              // .riv 文件或序列帧/视频清单 URL
      poster?: string;
      aspectRatio?: string;      // 默认 "16/10"
    };
    highlights: string[];        // 3~4 条核心亮点
    publishedAt: string;         // ISO-8601 日期
  }
  ```

#### Collection 2：`weekly`（`src/content/weekly/<issue-slug>.mdx`）
- **定位**：借鉴阮一峰《科技爱好者周刊》，持续发掘、试毒与评测服务普通人日常生活的软件与 AI 工具；Schema 设计高度结构化，便于未来由 AI Agent 自动采集信息并直接发起 Git PR 起草。
- **好软件投稿入口**：页眉/页尾与栏目页明确提供「推荐好软件 / Submit a Tool」入口，统一跳转至本仓库预设模板的 **GitHub Issues / Discussions**（不占用站点 D1 表单）。
- **Frontmatter Schema**：
  ```ts
  {
    issueNumber: number;         // 期号，如 1, 2, 3（渲染为 Weekly #01）
    title: string;
    description: string;         // 摘要（用于 SEO / RSS / 卡片）
    locale: "en" | "zh";
    translationKey?: string;     // 可选：关联另一语言译文，如 "weekly-001"
    publishedAt: string;         // ISO-8601 时间戳
    updatedAt?: string;
    draft?: boolean;             // 默认 false；draft=true 不参与生产构建与 RSS
    tags: string[];              // 如 ["everyday-ai", "macOS", "local-first"]
    picks?: Array<{              // 可选：结构化好物元数据，供目录/Agent/摘要卡片复用
      name: string;
      url: string;
      verdict: "recommended" | "worth-trying" | "watch";
      oneLiner: string;
      pricing?: "free" | "open-source" | "freemium" | "paid";
    }>;
    githubDiscussionTerm?: string; // 可选：精确绑定 GitHub Discussion 标题/编号（默认按 canonical slug 映射）
  }
  ```

#### Collection 3：`essays`（`src/content/essays/<slug>.mdx`）
- **定位**：深度文章、产品哲学与 Build-in-Public 研发复盘。
- **Frontmatter Schema**：
  ```ts
  {
    title: string;
    description: string;
    locale: "en" | "zh";
    translationKey?: string;
    publishedAt: string;
    updatedAt?: string;
    draft?: boolean;
    series?: string;             // 可选系列名，如 "Building Tuulik"
    tags: string[];
    readingTimeOverride?: number;
    githubDiscussionTerm?: string;
  }
  ```

### 5.4 多维 RSS 订阅源矩阵

| 路由 | 覆盖范围 | 说明 |
| --- | --- | --- |
| `/rss.xml` | 全站内容（EN 优先或全语言聚合，明确 `<language>` 与分类标签） | 默认主订阅源 |
| `/zh/rss.xml` | 中文全站内容（中文 `Weekly` + 中文 `Essays`） | 中文读者一站订阅 |
| `/en/rss.xml` | 英文全站内容（英文 `Weekly` + 英文 `Essays`） | 英文读者一站订阅 |
| `/weekly/rss.xml` | `Weekly` 周刊独立源（全语言或英文默认） | 面向只想追好物周刊的读者 |
| `/zh/weekly/rss.xml` | 中文 `Weekly` 周刊独立源 | 面向中文周刊读者 |

> 所有页面 `<head>` 按当前语言与栏目注入标准 `<link rel="alternate" type="application/rss+xml" ... />`，页面页脚提供清晰可复制的 RSS 订阅面板。

---

## 6. Design System, Motion Hierarchy & Signature Interactions（视觉系统与灵魂交互）

### 6.1 钢琴镜面黑（Glossy Mirror Black）视觉系统

1. **核心材质定义（严禁发灰发雾）**：
   - **纯黑光学基底**：主画布采用纯正深邃黑（`#000000` / `#030305`），表面卡片采用高透深黑镜面层（`#07070A` ~ `#0B0B0F`），搭配 **1px 锐利顶边/对角镜面高光（Specular Rim Highlight）** 与极低漫反射微光。
   - **反模式红线**：严禁使用低对比度的雾面灰黑（如 `#1E1E24` / `#2A2A2E` 大面积背景 + 浑浊 `backdrop-blur` 灰雾层），确保整体观感如抛光黑曜石 / 钢琴漆面般清澈通透。
2. **排版层级（艺廊张力 + 冷静阅读）**：
   - **Display Serif（雕塑感展示衬线体）**：用于首页宣言大标题、`Products` 展厅标题与文章主标题（如 `Instrument Serif` / `Newsreader` 搭配中文宋体/思源宋体兜底），营造艺廊雕塑感。
   - **Body Sans（利落现代无衬线）**：用于导航、产品说明与正文阅读，确保中英文混排清晰舒适。
   - **Metadata Mono（等宽字体）**：用于 CRT BIOS 序列、周刊期号（`#01`）、时间戳、光标坐标/区域标签、`via GitHub` 徽标与代码块（参考 `ruum-site` 的 `Maple Mono` / 系统等宽回退）。
3. **主题切换（默认钢琴镜面黑 + 丝滑浅色阅读模式）**：
   - 默认主题为**钢琴镜面黑**（不因系统浅色偏好强制丧失默认品牌初印象，首次访问呈现镜面黑；用户点击主题切换后持久化至 `localStorage`）。🔶 `[ASSUMPTION]`：首次访问默认呈现「钢琴镜面黑」以保证 CRT 开机穿镜隐喻完整，浅色模式由导航栏一键丝滑切换并持久化（若主人希望尊重 `prefers-color-scheme: light` 自动进入浅色，可在开写前调整）。
   - 浅色阅读模式采用克制纸白/冷瓷白（`#FAFAFA` / `#FFFFFF` 基底 + 高对比度纯黑字 + 锐利 1px 浅灰银线），并在 `<head>` 内联极简防闪烁脚本（零 FOUC）。
4. **动静分层与动效插槽**：
   - **动态区（Home Hero + `/products` 展厅）**：Phase 1 使用纯 CSS / 轻量 Pointer 镜面反射光效与平滑滚动节奏；组件层必须抽离统一的 `<ProductVisualStage />` 渲染插槽，支持声明式切换：
     - `css-specular`（Phase 1 默认：真实暗色产品截图 + 镜面光泽边框与微倾高光）；
     - `rive`（预留加载 `.riv` 交互状态机动画）；
     - `video-sequence`（预留加载 Blender 预渲染 WebM/MP4 或序列帧，按视口可见性懒加载与暂停）。
   - **绝对安静区（`/weekly/[slug]` + `/essays/[slug]` 正文页）**：关闭一切装饰性背景浮动光效与视线干扰，保持 `antfu.me` 级别的纯净居中阅读栏（建议行宽 `65ch–72ch`、舒适行高 `1.75–1.85`、简洁目录与代码高亮）。

### 6.2 80/90s 老电脑 CRT 开机仪式动画

1. **交互流程（总时长 ~2.0 秒）**：
   - **0.0s – 0.35s（通电唤醒）**：纯黑画面中心亮起一道极细复古 CRT 水平辉光并瞬间舒展，伴随极其克制的扫描线纹理。
   - **0.35s – 1.45s（极简 BIOS 欢迎序列）**：以等宽磷光字逐行快闪 3–4 行极简自检信息（例：`JSONLEE PERSONAL SYSTEM · REV 1994/2026`、`MEMORY CHECK ... OK`、`EVERYDAY AI KERNEL ... READY`、`MOUNTING LIVING ROOM ...`）。
   - **1.45s – 2.00s（穿镜显影）**：复古扫描线收缩化作一道锐利镜面高光扫过屏幕，平滑淡出揭示下方的现代钢琴镜面黑首页。
2. **控制、重播与无障碍/SEO 铁律**：
   - **随时跳过**：动画播放期间，用户任意点击屏幕、滚动或按下任意键（`Escape` / `Space` / `Enter` 等），在 `<= 150ms` 内立即平滑淡出结束；右下角提供极轻提示（`Click or press any key to skip`）。
   - **会话防重播**：首次播放或跳过后，写入 `sessionStorage.setItem('blog:boot:played', '1')`，同一浏览器会话内刷新或切页不再重播。
   - **彩蛋重播**：全站页脚角落提供 **`Replay Boot`** 按钮（附极简终端图标），点击后无论当前位于何页均可随时重播开机仪式动画。
   - **零 SEO 损耗**：页面真实 HTML 内容在首字节即已完整渲染于 DOM 中（开机层仅为客户端 progressive-enhancement 覆盖层，绝不阻塞 SSR/静态 HTML 输出，也绝不把正文隐藏在 `display: none` 中）。
   - **自动跳过条件**：检测到搜索引擎爬虫/无头抓取 UA、关闭 JS、或用户系统开启 `prefers-reduced-motion: reduce` 时，**完全不挂载开机覆盖层**，零动画直出页面。

### 6.3 实时多人自定义虚拟光标（Live Multiplayer Cursors · Phase 2）

1. **连接与跨页不断连架构**：
   - 服务端基于 **Cloudflare Durable Objects + WebSocket Hibernation API**（空闲自动休眠以将常驻计费压至最低，且可承载高并发短连接）。
   - 前端结合 **Astro View Transitions（`<ClientRouter />`）** 与持久化控制器（`transition:persist`），用户在 `/` → `/products` → `/weekly` 间切换时 WebSocket **保持长连接不断开**，仅发送轻量 `route_change` 帧更新当前所在区域。
   - 网络断开时采用指数退避重连（上限 30s）；WebSocket 不可用时静默降级，**绝不弹出报错 Toast 或阻塞任何阅读交互**。
2. **身份、昵称与区域感知**：
   - **唯一样式与颜色分配**：内置一组精致协调的虚拟光标样式（例如 6–8 种几何/复古像素/镜面箭头形态）与高辨识度纯黑背景色板（8–12 色）；新访客入房时由 DO 分配当前房间未占用的 `(style, color)` 组合，样式撞款时优先错开颜色。
   - **昵称解析策略**：
     - 已通过 Phase 3 GitHub / Google OAuth 登录的用户：默认取其账号昵称（可手动改名）。
     - 未登录游客：自动分配趣味匿名代号（可结合 User-Agent 中公开且合法的 OS 家族提示生成，如 `Mac · Night Owl #42`、`Win · Pixel Fox #17`、`iOS · Quiet Spark #08`），**明确遵守浏览器安全沙箱边界——绝不试图读取也不伪称读取真实系统用户名**。
   - **区域感知标签（Section Awareness）**：光标旁以极轻半透明镜面药丸标注访客当前浏览区域（例如 `Viewing Ruum`、`Reading Weekly #01`、`Exploring Home`、`Browsing Essays`），依据当前路由及页面 `data-cursor-section` 锚点自动更新（去抖节流，避免高频抖动）。
3. **角落极简镜面自选浮窗**：
   - 位于视口右下角（或左下角，移动端自动收敛为极简圆形触发钮），风格与钢琴镜面黑浑然一体，展开后支持 4 项轻量控制：
     1. **自选光标样式**（即时预览并广播给房间）；
     2. **自选光标颜色**；
     3. **修改显示昵称**（纯文本转义、过滤控制字符、长度限制 `1–20` 字符、基础敏感词/XSS 清洗）；
     4. **一键隐藏他人光标**（开关持久化到 `localStorage`，开启隐藏后立即停止渲染他人及模拟光标，且仍可随时重新打开）。
   - 浮窗同时展示极简在线状态点（如 `6 exploring`），不制造社交压迫感。
4. **防拥挤上限节流与冷启动自然游走兜底**：
   - **防拥挤上限（Hard Cap = 6~8 个）**：无论同时在线 10 人还是 5,000 人，客户端同屏最多仅渲染 **6~8 个**（建议默认上限 `8`，移动端小屏收紧至 `4`）最活跃的他人光标，按「同路由优先 > 最近活跃时间」动态筛选；所有虚拟光标容器严格设置 `pointer-events: none` 与受控 `z-index`（低于导航栏、浮窗、评论输入框与弹窗），绝不遮挡正文阅读或阻断点击操作。
   - **坐标同步与带宽节流**：客户端采用 `50ms–80ms`（12–20Hz）节流发送归一化相对坐标（以内容主容器中心/相对宽度与视口高度比例编码，避免不同分辨率下光标漂移到黑边外），接收端使用平滑插值（lerp / spring）渲染流畅轨迹。
   - **冷启动兜底（5~6 个温柔游走光标）**：当房间内真实活跃访客少于 5~6 人时，系统自动补足至 **5~6 个**轻盈游走的虚拟光标（优先采用脱敏后的匿名历史真实游走轨迹回放，冷启动零历史数据时采用自然贝塞尔曲线 + 真实页面锚点停留节奏生成温和轨迹，绝不机械直线往复）；每当真实新访客进入，对应数量的模拟光标优雅淡出让位；模拟光标同样受「一键隐藏他人光标」与 `prefers-reduced-motion` 全局约束（开启减弱动态效果时默认关闭他人与模拟光标动态移动）。

---

## 7. Unified Comments, Cloud AI/ADK Moderation & Zero-Admin Email Ops（融合评论、云端审核与邮箱后台 · Phase 3）

### 7.1 总体数据流与系统拓扑

```mermaid
flowchart LR
    V[Visitor / Reader] -->|Turnstile + Anonymous or GitHub/Google OAuth| W[Cloudflare Worker API]
    W -->|Write pending UUID v7 row| D1[(Cloudflare D1\nRFC 9562 UUID v7)]
    W -->|ctx.waitUntil Async Moderation| MOD{ModerationProvider\nCloud LLM / Future ADK HTTP}
    MOD -->|APPROVE| D1A[Status = approved\nVisible Immediately]
    MOD -->|REJECT| D1R[Status = rejected\nHidden + Audit Log]
    MOD -->|NEED_HUMAN or Timeout/Error| D1P[Status = pending / degraded_pending]
    D1P -->|Resend Free Tier + HMAC-SHA256 Links| MAIL[Owner Inbox\nEmail-as-Admin]
    MAIL -->|One-Click Approve / Reject / Delete| WACT[Worker Signed Action Endpoint]
    BOT[Future Ops Bot] -->|API Key Auth| HAPI[Headless Moderation API]
    WACT --> D1
    HAPI --> D1
    GH[(GitHub Discussions\nGraphQL API)] -->|Edge Proxy + SWR Cache| W
    D1A -->|Chronological Merge| UI[Unified Glossy Mirror Comment UI\nwith 'via GitHub' badge]
    W -->|Cached GH Comments| UI
```

### 7.2 认证、防刷与投稿边界

1. **Cloudflare Turnstile**：所有评论提交接口（含匿名与已登录）必须校验服务端 Turnstile Token，结合 IP 哈希速率限制防止刷屏与滥用。
2. **可选登录与匿名共存**：
   - **匿名免登录评论**：用户填写可选昵称（默认匿名代号）+ 可选邮箱（仅用于回复/gravatar 哈希，绝不公开明文）+ 评论正文即可提交；提交后立即可见「已提交，AI 正在审核 / 待确认」状态反馈。
   - **GitHub / Google OAuth 可选登录**：使用标准 OAuth 2.0 + PKCE（Worker 原生实现，无需重量级第三方 Auth SaaS），签发 `HttpOnly + Secure + SameSite=Lax` 会话 Cookie；登录用户评论展示对应平台认证标识，并自动将账号昵称同步给 Phase 2 实时虚拟光标。
   - **明确排除微信/抖音登录**：微信开放平台与抖音开放平台网站应用均要求企业/个体工商户主体资质，个人站点不予接入。
3. **软件投稿分流**：`Weekly` 好软件推荐与工具自荐统一引导至本仓库 **GitHub Issues / Discussions** 模板链接，保持评论区纯粹聚焦交流讨论。

### 7.3 统一评论流（D1 + GitHub Discussions 边缘代理融合）

1. **解决双痛点**：
   - **中国大陆直连可达**：浏览器不直接请求 `github.com` / `giscus.app`；全部 GitHub Discussions 数据由 Cloudflare Worker 在边缘使用服务端只读凭据通过 GitHub GraphQL API 拉取并缓存在 D1（`github_discussion_cache`）与 Cloudflare Cache 中（SWR 策略：如 5 分钟新鲜期 + 后台刷新，单篇文章无对应 Discussion 时缓存空状态避免重复击穿）。
   - **零 iframe 视觉割裂**：前端仅存在一套纯黑镜面原生评论组件（支持浅色模式联动），按发布时间线（或最新/最早切换）融合渲染：
     - 来自 D1 的已过审站内评论（支持单层/两层回复）；
     - 来自 GitHub Discussions 的评论与回复，展示原作者头像、名称、**`via GitHub`** 徽标及指向原 Discussion 评论的外部直链。
2. **内容安全**：所有站内与 GitHub 评论渲染前均经过严格 Markdown/HTML 白名单清洗，彻底阻断存储型 XSS。

### 7.4 云端 7×24 AI/ADK 审核引擎（预留标准 ADK HTTP 契约）

1. **7×24 云端异步运行**：评论落库后通过 Cloudflare Worker `ctx.waitUntil()`（并保持队列解耦接口）异步执行审核，**完全不依赖博主本地电脑或本地 Bot 在线**。
2. **可插拔 `ModerationProvider` 抽象**：
   - **Phase 3 默认实现（`CloudLlmModerationProvider`）**：直连云端结构化模型 API（或 Cloudflare AI Gateway），强制 JSON Schema 输出，低成本、低延迟。
   - **标准 ADK HTTP 契约（`AdkHttpModerationProvider`）**：通过环境变量开关（`MODERATION_PROVIDER=adk_http` + `ADK_MODERATION_ENDPOINT` + `ADK_MODERATION_TOKEN`）即可零代码改造切换至独立云端 ADK 审核服务。契约如下：
     - **Request**: `POST {ADK_MODERATION_ENDPOINT}`
       - Headers: `Authorization: Bearer <token>`, `Content-Type: application/json`, `Idempotency-Key: <moderation_job_uuid_v7>`
       - Body:
         ```json
         {
           "jobId": "019...",
           "commentId": "019...",
           "contentSlug": "weekly/001",
           "locale": "zh",
           "authorType": "anonymous | github | google",
           "authorName": "string",
           "body": "string",
           "contextSummary": "optional article title/excerpt",
           "createdAt": "2026-12-04T09:00:00.000Z"
         }
         ```
     - **Response (`200 OK`)**:
       ```json
       {
         "decision": "APPROVE | NEED_HUMAN | REJECT",
         "confidence": 0.94,
         "categories": ["spam", "abuse", "off_topic"],
         "reason": "Concise human-readable explanation",
         "providerVersion": "adk-mod-v1"
       }
       ```
3. **三态判定与 Fail-Safe 降级**：
   - `APPROVE`：评论状态更新为 `approved`，立即在前端可见。
   - `REJECT`：评论状态更新为 `rejected`（对公众隐藏，保留审计记录与原因，防止误杀无法追溯）。
   - `NEED_HUMAN`：评论维持 `pending`，立刻触发 Resend 审批邮件通知博主。
   - **异常自动降级**：若云端模型/ADK 接口超时（默认 `8s`）、返回非 2xx、网络中断或 JSON 校验失败，**严禁误放行也严禁静默丢弃**——自动标记为 `degraded_pending`，记录错误摘要至 `moderation_jobs`，并立刻发送 Resend 人工审批告警邮件。

### 7.5 零 `/admin` · 邮箱即后台（Resend）与 Headless 审核 API

1. **严禁构建 `/admin` Web 页面**：减少攻击面与维护成本，全链路管理通过邮件与受保护的 Headless API 完成。
2. **Resend 免费层审批邮件**：
   - 触发场景：
     - 实时触发：`NEED_HUMAN` 或 `degraded_pending` 评论；
     - 定期汇总（可选 Cron Trigger）：每日摘要邮件（列出当日自动通过、自动拦截与待审统计，严格控制邮件条数适配 Resend 免费层 `100 封/日 · 3,000 封/月` 额度）。
   - 邮件正文包含：文章标题与链接、评论者信息（匿名/GitHub/Google）、完整评论原文（HTML 转义防注入）、AI 审核理由与置信度，以及三个醒目的 **HMAC-SHA256 一次性签名操作链接**：
     - **`Approve`（通过）**
     - **`Reject`（拒绝隐藏）**
     - **`Delete`（软删除归档）**
   - **签名安全机制**：
     - 每个操作链接绑定独立的 `moderation_action_tokens` 记录（UUID v7 主键 + 32B 随机 nonce 哈希 + `comment_id` + `action` + `expires_at` 默认 7 天 + `used_at`）。
     - URL 携带 `tokenId`、`exp`、`sig = HMAC_SHA256(EMAIL_ACTION_SECRET, tokenId|commentId|action|exp)`，服务端使用常量时间比对验证签名与 `expires_at`；首次点击需防邮件客户端安全扫描器预抓取（GET 展示轻量确认页或二次确认按钮 + POST 执行最终状态变更，彻底避免防病毒扫描器自动触发 `Approve`/`Delete`！）。
     - 执行后立即将同评论关联的其余未用 action token 失效并写入 `audit_logs`。
3. **Headless 审核 API（面向未来运营 Bot）**：
   - 端点前缀：`/api/ops/moderation/*`（`GET /pending`、`GET /comments/:id`、`POST /comments/:id/decision`、`GET /stats`）。
   - 鉴权：独立高熵 Bearer API Key（Cloudflare Worker Secret `OPS_MODERATION_API_KEY`，常量时间比对），全部调用写入 `audit_logs`（`actor_type = 'ops_bot'`）。

---

## 8. Engineering Foundation & Cross-DB Portable Schema（工程底座与 UUID v7 可迁移数据设计）

### 8.1 工程栈规范（对齐 `ruum-site` 与 `vp+` Vite+ v1.8.0）

| 层级 | 选型与规范 | 说明 |
| --- | --- | --- |
| **工具链底座** | **`vp+`（Vite+ v1.8.0，`vp create`）** | 统一承接 `oxfmt`（格式化）、`oxlint`（静态检查）、`vitest`（单元/集成测试）、`vp run`、`vp check`；彻底淘汰 Turborepo、ESLint、Prettier。 |
| **Web 框架** | **Astro 7 + React 19** | 静态优先（Static/Hybrid）+ `@astrojs/cloudflare` 适配器；高互动部件（光标画布/面板、评论区、主题/开机控制）以轻量 React 19 Islands 挂载。 |
| **样式方案** | **UnoCSS（`@unocss/astro`）+ CSS Custom Properties** | 复用 `ruum-site` 已跑通的 UnoCSS 体系，通过语义化 CSS 变量精准控制钢琴镜面黑与浅色阅读双主题 Token。 |
| **边缘运行时与存储** | **Cloudflare Workers + D1 + Durable Objects + Turnstile + Resend** | 单仓直出部署至 `jsonlee12138.com`（`wrangler.jsonc` 统一声明 `ASSETS`、`DB`、Durable Object 绑定与 Cron Trigger）。 |
| **多语言治理** | **`x18n`（`@x18n/cli` + `@x18n/devtools`）** | 框架无关的 i18n 治理与检查工具链（非运行时库）：标准 JSON/YAML locale 资源格式 + `x18n` 兼容的 Astro 7 / React 19 轻量运行时（由 `task-planner` 定型）；支持 `--json` Agent 翻译协作。 |
| **质量门禁** | `astro check && vp check && x18n check && vitest run` | 每次 PR / 发布必须零错误通过类型检查、oxlint/oxfmt 校验、`x18n` 缺键/未用键/占位符/过期翻译校验与核心单测。 |

### 8.2 数据库跨库可迁移硬约束（RFC 9562 UUID v7 + ANSI-SQL 友好）

为保障未来流量与业务规模跃升时可无痛从 **Cloudflare D1（SQLite）迁移至 PostgreSQL 或分库分表架构**，数据库设计必须严格遵守以下 6 条红线：

1. **全表主键强制 RFC 9562 UUID v7**：
   - 所有核心业务表主键 `id` 均由应用层统一工具函数生成标准 **RFC 9562 UUID v7**（48-bit Unix 毫秒时间戳 + 4-bit 版本 `0111` + 12-bit 单调递增子毫秒序列/随机位 + 2-bit 变体 `10` + 62-bit 随机位），在 D1 中以标准 36 字符小写连字符 `TEXT` 存储（如 `019392a8-7c40-7b1a-9f2c-4d8e1a2b3c4d`），迁移至 PostgreSQL 时可直接零转换映射为原生 `UUID` 类型。
   - **收益**：全局唯一（跨库合并/双写零冲突）、时间单调递增（B-Tree 索引顺序追加写入，无 UUID v4 随机页分裂问题）、对齐 Google UUID v7 语义。
2. **禁止使用自增主键与隐藏 `ROWID` 语义**：所有表严禁依赖 `INTEGER PRIMARY KEY AUTOINCREMENT` 作为业务主键或外键。
3. **统一可移植类型映射**：
   - 时间戳：统一 `TEXT NOT NULL` 存储严格 **UTC ISO-8601 毫秒格式**（`YYYY-MM-DDTHH:MM:SS.sssZ`），字典序等价于时间序，迁移至 PostgreSQL 直接映射 `TIMESTAMPTZ`。
   - 布尔值：统一 `INTEGER NOT NULL DEFAULT 0 CHECK (col IN (0, 1))`，迁移至 PostgreSQL 映射 `BOOLEAN`。
   - 枚举状态：统一 `TEXT NOT NULL CHECK (col IN (...))`，避免隐式魔数。
   - JSON 载荷：统一 `TEXT` 存储规范 JSON 字符串（迁移至 PostgreSQL 映射 `JSONB`），**严禁把核心查询/索引过滤条件藏在 JSON 内部**。
4. **显式外键与命名复合索引**：外键显式声明 `REFERENCES ...`，索引统一采用清晰命名规范（`idx_<table>_<cols>` / `uq_<table>_<cols>`）。
5. **幂等与完整状态流转字段**：所有写接口与审核/邮件操作均具备幂等键（`idempotency_key` / `token_hash`）、逻辑状态与软删除字段（`deleted_at`），不依赖物理删除留空洞。
6. **避免 SQLite 专有黑魔法**：SQL 查询与迁移脚本严禁使用 `GLOB`、`MATCH`、`INSERT OR REPLACE`（会隐式删插破坏外键，统一用标准 `INSERT ... ON CONFLICT (...) DO UPDATE`）、或依赖 SQLite 动态弱类型特性。

### 8.3 核心数据表逻辑 Schema 蓝图（Phase 3 D1）

| 表名 | 主键 | 核心字段 | 关键约束与索引 | PostgreSQL 迁移映射 |
| --- | --- | --- | --- | --- |
| **`users`** | `id` (UUID v7) | `display_name`, `avatar_url`, `email_hash`, `role` (`reader`/`owner`), `cursor_pref_json`, `created_at`, `updated_at` | `CHECK (role IN ('reader','owner'))` | `id UUID PRIMARY KEY`, `*_at TIMESTAMPTZ`, `cursor_pref_json JSONB` |
| **`oauth_identities`** | `id` (UUID v7) | `user_id` (FK→`users.id`), `provider` (`github`/`google`), `provider_user_id`, `provider_username`, `created_at`, `updated_at` | `UNIQUE(provider, provider_user_id)`；`idx_oauth_user_id` | 同结构，显式外键保留 |
| **`comments`** | `id` (UUID v7) | `content_slug`, `content_type` (`weekly`/`essays`/`products`), `locale` (`en`/`zh`), `parent_id` (nullable FK→`comments.id`), `user_id` (nullable FK→`users.id`), `author_type` (`anonymous`/`github`/`google`), `author_name`, `author_email_hash`, `body_markdown`, `body_sanitized_html`, `status` (`pending`/`approved`/`rejected`/`deleted`), `moderation_state` (`queued`/`ai_approved`/`ai_rejected`/`need_human`/`degraded_pending`/`human_approved`/`human_rejected`), `ip_hash`, `turnstile_verified` (0/1), `idempotency_key`, `created_at`, `updated_at`, `deleted_at` | `UNIQUE(idempotency_key)`；`idx_comments_slug_status_created (content_slug, status, created_at)`；`idx_comments_moderation_queue (status, moderation_state, created_at)` | `id UUID`, `turnstile_verified BOOLEAN`, `*_at TIMESTAMPTZ` |
| **`moderation_jobs`** | `id` (UUID v7) | `comment_id` (FK→`comments.id`), `provider` (`cloud_llm`/`adk_http`), `provider_version`, `decision` (`APPROVE`/`NEED_HUMAN`/`REJECT`/`ERROR`), `confidence`, `categories_json`, `reason`, `latency_ms`, `error_message`, `created_at` | `idx_mod_jobs_comment_created (comment_id, created_at)` | `categories_json JSONB` |
| **`moderation_action_tokens`** | `id` (UUID v7) | `comment_id` (FK→`comments.id`), `action` (`approve`/`reject`/`delete`), `token_hash` (SHA-256), `expires_at`, `used_at`, `revoked_at`, `created_at` | `UNIQUE(token_hash)`；`idx_mod_tokens_comment (comment_id, action)` | 同结构 |
| **`github_discussion_cache`** | `id` (UUID v7) | `content_slug`, `discussion_term`, `discussion_number`, `discussion_url`, `comments_json`, `etag`, `fetched_at`, `expires_at`, `updated_at` | `UNIQUE(content_slug)`；`idx_gh_cache_expires (expires_at)` | `comments_json JSONB` |
| **`audit_logs`** | `id` (UUID v7) | `actor_type` (`system`/`ai_moderator`/`owner_email`/`ops_bot`), `actor_ref`, `action`, `target_type`, `target_id`, `metadata_json`, `created_at` | `idx_audit_target (target_type, target_id, created_at)` | `metadata_json JSONB` |

---

## 9. Success Metrics & Guardrails（成功指标与护栏指标）

| 类别 | 指标 | 目标值 | 度量方式 |
| --- | --- | --- | --- |
| **Primary Metric（性能与 SEO）** | `/` 与 `/zh` 首屏直出 Lighthouse Performance / SEO 分数 | Performance `>= 95`、SEO `= 100`、CLS `<= 0.05`、LCP `<= 1.8s` | CI / 生产上线前 Lighthouse 与实测抓取验证 |
| **Primary Metric（内容生产效率）** | 发布一期 `Weekly` 或 `Essay` 的端到端操作步骤 | 纯 Git PR 合并即上线（`< 2 分钟` 自动部署，零 CMS 登录维护） | Cloudflare Workers 部署流水线耗时 |
| **Secondary Metric（评论可达性）** | 中国大陆网络环境下融合评论区（D1 + GitHub Discussions）渲染成功率 | `>= 99%`（不直接暴露浏览器请求 GitHub API） | Worker 边缘接口成功率与模拟弱网/无直连 GitHub 实测 |
| **Secondary Metric（审核自动化）** | 云端 AI/ADK 审核自动处置率与降级零丢失率 | 正常/垃圾评论自动处置率 `>= 85%`；接口异常 100% 降级 `degraded_pending` 并邮件触达 | `moderation_jobs` 与 `audit_logs` 统计 |
| **Guardrail Metric（光标体验与成本）** | 实时光标同屏最大数量与阅读干扰率 | 同屏严格 `<= 8` 个；点击/阅读遮挡事件 `= 0`；无访客时 DO 100% 进入 WebSocket Hibernation 休眠 | 压测与 Cloudflare DO 监控指标 |
| **Guardrail Metric（数据可迁移性）** | D1 Schema UUID v7 与 ANSI-SQL 兼容性 | 100% 核心表主键通过 RFC 9562 UUID v7 校验；零 SQLite 专有破坏性语法 | 自动化 Schema & 迁移单测 |

---

## 10. User Story Mapping, Epics & Vertically Sliced Stories（故事地图与三阶段垂直切片）

### 10.1 User Story Map（骨干活动 × 三阶段切片）

| 骨干活动（Activity） | Phase 1：工程与视觉内容基座 | Phase 2：实时多人虚拟光标 | Phase 3：融合评论、云端审核与上线 |
| --- | --- | --- | --- |
| **1. 首次抵达与氛围建立** | 80/90s CRT 2 秒开机动画（可跳过/防重播/`Replay Boot`/SEO 豁免）；钢琴镜面黑 + 浅色切换；`/` 与 `/zh` 静态直出 | DO + View Transitions 持久连接；自定义光标面板（样式/颜色/昵称/显隐）；区域感知；6~8 上限与 5~6 冷启动游走 | 登录态用户名自动绑定到实时光标身份 |
| **2. 探索理念与自研产品** | 个人宣言首页；`/products` 双语展厅（真实暗色截图 + Rive/Blender 标准动效槽位） | 光标区域标签实时显示 `Viewing Ruum` 等产品驻留状态 | 生产域名上线 + GitHub Profile Website 回填引流 |
| **3. 阅读周刊与深度文章** | `/weekly`（好物结构化元数据 + GitHub 投稿入口）与 `/essays`（自由单语/译文关联 + 安静阅读）；多维 RSS 源 | 光标区域标签显示 `Reading Weekly #01`；一键隐藏光标保持纯净阅读 | 融合评论流（D1 站内 + GitHub Discussions 边缘缓存 + `via GitHub` 标识） |
| **4. 互动反馈与零后台运营** | `archive/v1` 归档与 `vp+` / Astro 7 / Workers 单仓基座与 `vp check` 门禁 | 异常断连静默降级、防恶意高频坐标广播限流 | D1 UUID v7 Schema；Turnstile + GitHub/Google OAuth + 匿名评论；云端 AI/ADK 审核；Resend HMAC 邮件审批 & Headless API |

### 10.2 Epic Hypotheses（三阶段史诗假设）

- **Phase 1 Epic（工程与视觉内容基座）**：我们相信，通过先归档旧仓并落地 `vp+` + Astro 7 + Cloudflare Workers 单仓骨架、钢琴镜面黑双主题设计系统、零 SEO 损耗的 CRT 开机仪式以及纯 Git Markdown/MDX 三大栏目与多维 RSS，我们能够彻底消除旧 CMS 运维负债并打造出兼具强品牌记忆点与 100 分 SEO 的个人大本营主干。
- **Phase 2 Epic（实时多人自定义虚拟光标）**：我们相信，通过 Cloudflare Durable Objects + WebSocket Hibernation 与 View Transitions 跨页持久连接、可控自定义浮窗、区域感知以及「6~8 活跃上限 + 5~6 自然游走冷启动兜底」策略，能够在零阅读干扰与极低边缘成本的前提下，让静态个人网站拥有充满温度的「多人数字客厅」生命力。
- **Phase 3 Epic（融合评论、云端 AI/ADK 审核、邮箱后台与上线）**：我们相信，通过 RFC 9562 UUID v7 跨库可迁移 D1 Schema、GitHub Discussions 边缘代理融合渲染、云端 7×24 AI/ADK 可插拔审核管线以及 Resend HMAC 签名邮箱审批 + Headless API，能够同时打通国内普通读者与海外 GitHub 用户的无障碍交流闭环，并实现零 `/admin` 维护负担与未来向 PostgreSQL 平滑演进的能力。

### 10.3 全量垂直切片 Story 清单与依赖关系（共 14 个 Story）

| 阶段 | Story 编号 | 标题（对应 Linear `[Story]`） | 关键前置依赖 | 优先级 |
| --- | --- | --- | --- | --- |
| **P1** | `P1-S1` | 归档旧版仓库（`archive/v1`）并落地 `vp+` / Astro 7 / React 19 / Cloudflare Workers 单仓工程基座 | — | Urgent |
| **P1** | `P1-S2` | 实现钢琴镜面黑设计系统、浅色阅读模式无缝切换与双语根路径直出路由（`/` 与 `/zh`） | `P1-S1` | Urgent |
| **P1** | `P1-S3` | 打造 80/90s CRT 老电脑开机仪式动画、会话防重播与 `Replay Boot` 彩蛋 | `P1-S1` | High |
| **P1** | `P1-S4` | 构建个人宣言首页、自研产品展厅（`/products`）与 Rive/Blender 动效插槽 | `P1-S2` | High |
| **P1** | `P1-S5` | 上线日常 AI 好物周刊（`/weekly`）、思考日志（`/essays`）与多维 RSS 订阅源 | `P1-S2` | High |
| **P2** | `P2-S1` | 建立 Cloudflare Durable Objects 实时光标广播通道与 View Transitions 跨页不断连 | `P1-S2` | High |
| **P2** | `P2-S2` | 实现自定义虚拟光标面板（样式/颜色/昵称/显隐）与页面区域感知标签 | `P2-S1` | High |
| **P2** | `P2-S3` | 落地同屏人数上限节流（6~8 个）与冷启动自然游走光标兜底（5~6 个） | `P2-S1` | High |
| **P3** | `P3-S1` | 设计并迁移 RFC 9562 UUID v7 跨库可迁移 D1 Schema（用户、评论、审核与讨论缓存） | `P1-S1` | Urgent |
| **P3** | `P3-S2` | 集成 Turnstile 防刷与 GitHub / Google OAuth 可选登录及匿名免登录评论提交 | `P3-S1`, `P2-S2` | High |
| **P3** | `P3-S3` | 实现 GitHub Discussions 边缘代理缓存与 D1 站内评论统一镜面融合渲染 | `P3-S1` | High |
| **P3** | `P3-S4` | 构建云端 7×24 异步 AI/ADK 审核管线（预留标准 ADK HTTP 契约与超时降级） | `P3-S1`, `P3-S2` | High |
| **P3** | `P3-S5` | 落地无 Admin 邮箱后台（Resend HMAC-SHA256 签名审批）与 Headless 审核 API | `P3-S1`, `P3-S4` | High |
| **P3** | `P3-S6` | 完成 `jsonlee12138.com` 生产部署、全链路验收、SEO/性能门禁与 GitHub Profile 回填 | `P1-S4`, `P1-S5`, `P2-S3`, `P3-S3`, `P3-S5` | Urgent |

> 全部 14 个 Story 的详细 Mike Cohn 用例、Gherkin 验收标准（Given/When/Then）、边界条件、Non-Goals 与 INVEST 校验已完整拆建并同步至 Linear Project `blog`（Team `JSO`），工程侧可直接按单逐个 TDD 推进。

---

## 11. Out of Scope（明确不做的范围）

1. **彻底移除旧 CMS 与数据库栈**：不再保留或维护 Payload CMS、Next.js、Neon Postgres、Turborepo、ESLint、Prettier 与 Vercel 路由重写配置。
2. **不开发任何 `/admin` 管理页面**：所有人工审核与状态管理严格收口至 Resend 签名邮件与 Headless 审核 API。
3. **不接入微信 / 抖音 OAuth 登录**：受限于国内开放平台企业/个体户主体准入门槛，本期及可预见个人站阶段均不接入。
4. **不强制双语逐篇翻译 `Weekly` 与 `Essays`**：避免内容维护负担拖垮写作频率。
5. **不自建站内软件投稿数据库表单**：好软件推荐与投稿统一引导至 GitHub Issues / Discussions。
6. **Phase 1 不制作或引入重型 3D WebGL 场景 / 假封面占位图**：首期以纯代码镜面高光 + 真实暗色产品截图交付，Rive `.riv` 与 Blender 序列帧仅预留标准组件插槽待后续素材到位即插即用。
7. **不依赖本地机器常驻 Bot 执行在线评论审核**：所有实时审核逻辑必须在 Cloudflare Worker 云端 7×24 闭环。

---

## 12. Dependencies, Risks, Release Readiness & Rollback（依赖、风险与上线回滚）

### 12.1 外部与基础设施依赖

- **Cloudflare 账号与域控**：`jsonlee12138.com` DNS 托管于 Cloudflare；开通 Workers、D1、Durable Objects、Turnstile（Site Key + Secret Key）。
- **Resend 账号与发信域名**：完成发信子域（如 `mail.jsonlee12138.com`）SPF / DKIM / DMARC 解析校验，确保审批邮件不进垃圾箱。
- **OAuth 应用凭据**：创建 GitHub OAuth App 与 Google OAuth 2.0 Web Client，配置生产与本地回调 URL。
- **GitHub API 凭据**：配置最小权限只读 Fine-grained Token（`discussions: read`）供 Cloudflare Worker 边缘代理拉取指定仓库 Discussions。
- **云端 AI 审核模型凭据**：配置云端 LLM API Key / Cloudflare AI Gateway 路由及对应限额，以及后续切换 ADK 的可选配置槽位。

### 12.2 风险登记簿与缓解策略

| 风险项 | 严重度 | 缓解策略 |
| --- | --- | --- |
| **CRT 开机动画拖累 LCP / 伤害搜索引擎索引** | 高 | 正文完整静态直出在 DOM，开机层仅作客户端渐进叠加；对爬虫 UA、`prefers-reduced-motion` 与无 JS 环境自动跳过，Lighthouse 实测验证 LCP `<= 1.8s`。 |
| **邮件客户端安全扫描器预点击 HMAC 审批链接导致误操作** | 高 | 签名链接 GET 请求仅渲染轻量确认页（不写库），真正状态变更由页面内 POST 表单或带 CSRF/nonce 的显式点击触发，彻底免疫企业/安全邮箱预取。 |
| **Durable Objects 高并发恶意刷坐标或长连接费用飙升** | 中 | 启用 WebSocket Hibernation API；单连接频率限制（最高 20 msg/s，超限节流/断连）与单 IP 并发连接上限；房间广播按活跃度硬截断 6~8 个。 |
| **GitHub GraphQL API 触发速率限制或短暂不可用** | 中 | Worker 边缘 + D1 `github_discussion_cache` 双层 SWR 缓存；GitHub 异常时优雅降级返回最近缓存快照（或仅展示 D1 站内评论），不阻塞页面渲染。 |
| **Resend 免费层额度耗尽（100 封/日 · 3,000 封/月）** | 中 | 云端 AI 审核先过滤 85%+ 正常与明显垃圾评论，仅 `NEED_HUMAN` / `degraded_pending` 触发即时邮件；短时爆发自动合并为防风暴摘要邮件。 |
| **Workers 隔离体时钟精度限制影响 UUID v7 单调性** | 中 | 应用层 UUID v7 生成器内置进程内单调计数器（同毫秒内递增 12-bit `rand_a` 序列位，遵循 RFC 9562 Section 6.2 Method 1），保证同毫秒高并发写入仍严格递增有序。 |

### 12.3 上线就绪清单与回滚预案

- **Release Readiness Gates**：
  - [ ] `archive/v1` 分支与 tag 已推送至远端留底。
  - [ ] `astro check && vp check && x18n check && vitest run` 100% 通过（零缺键、零未用键、零占位符不一致、零过期翻译）。
  - [ ] `/` 与 `/zh` HTTP 200 直出（零 JS 跳转）、`hreflang` / `canonical` / `sitemap.xml` / 多维 RSS 全部校验通过。
  - [ ] 钢琴镜面黑与浅色阅读模式在桌面与移动端无闪烁、无溢出、无发灰质感。
  - [ ] CRT 2 秒开机、任意键跳过、`sessionStorage` 防重播、`Replay Boot`、爬虫/减动效豁免实测通过。
  - [ ] 多人光标双浏览器实测跨页不断连、自定义面板同步、6~8 上限与 5~6 冷启动兜底生效。
  - [ ] 匿名评论、GitHub/Google 登录评论、GitHub Discussions 边缘合流、AI 审核三态与超时降级、Resend 签名审批（含防预取二次确认）与 Headless API 全链路验收通过。
  - [ ] GitHub Profile（`https://github.com/JsonLee12138`）Website 已回填为 `https://jsonlee12138.com`。
- **回滚预案**：若上线后发现阻断性故障，可通过 Cloudflare Workers Version Rollback 秒级切回上一个健康部署版本；极端情况下可基于已封存的 `archive/v1` 分支与 tag 恢复历史版本参考。

---

## 13. Assumptions & Open Questions（假设与待确认清单）

### 🔶 已标注假设（Assumptions）
1. 🔶 `[ASSUMPTION]` **首次访问默认主题**：默认以「钢琴镜面黑」作为所有首次访客的落地视觉（以保证 CRT 开机穿镜隐喻完整），而非按操作系统浅色模式自动跳过暗黑主题；用户切换浅色模式后由 `localStorage` 持久化记住。
2. 🔶 `[ASSUMPTION]` **`Jolio` 产品展厅信息**：首批产品卡片暂列 `Ruum`、`Tuulik`、`Lernstoff`、`Jolio`；其中 `Jolio` 公开定位文案、外链与真实暗色截图需在 Phase 1 录入前由主人确认或补充素材。
3. 🔶 `[ASSUMPTION]` **GitHub Discussions 归属仓库**：默认将 `JsonLee12138/jsonlee12138.github.io` 仓库开启 GitHub Discussions 作为评论与 `Weekly` 好软件投稿承接仓库。
4. 🔶 `[ASSUMPTION]` **邮件审批链接防误触**：Resend 邮件内点击 `Approve`/`Reject`/`Delete` 链接后，Worker 先展示极简镜面确认页再通过 POST 完成状态变更，避免 Gmail/Outlook/安全网关自动预抓取链接导致误审批。

### 🔵 待确认开放问题（Open Questions — 供 `task-planner` 与主人拍板）
1. 🔵 `[OPEN QUESTION]` **Phase 3 云端默认审核模型选型**：Phase 3 默认内置的 `CloudLlmModerationProvider` 优先接入哪家云端模型（例如 Cloudflare Workers AI 免费额度内轻量模型、Gemini Flash、还是 OpenAI/DeepSeek API）？
2. 🔵 `[OPEN QUESTION]` **首批 `Products` 暗色真实截图来源**：`Ruum`（仓库内已有 `assets/screenshot.png`）、`Tuulik`、`Lernstoff`、`Jolio` 各自的真实暗色高分截图是在 Phase 1 开发时从对应项目仓库采集，还是由主人统一提供放至 `public/images/products/`？
3. 🔵 `[OPEN QUESTION]` **每日摘要邮件是否默认开启**：除 `NEED_HUMAN` / 降级评论实时发信外，是否需要配置 Cloudflare Cron Trigger 每日发送一封评论/审核汇总邮件至主人邮箱？
