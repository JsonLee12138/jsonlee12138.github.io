# 个人大本营 `blog`（`jsonlee12138.com`）完全重构系统架构与工程技术方案（ARCHITECTURE）

| 字段 | 内容 |
| --- | --- |
| **文档版本** | `v1.0`（Red-Team Converged · `arch-redteam: PASS`） |
| **编写日期** | `2026-12-04` |
| **权威需求输入** | `/Users/jsonlee/Projects/Web/blog/docs/PRD.md`（v1.0）· [Linear PRD Document](https://linear.app/jsonlee/document/blogjsonlee12138com完全重构-prd-v10-a63e5577baef) |
| **Linear Project** | `blog`（ID: `6a16010a-6ba5-4ed2-bd38-c2849ef1c4da` · Team `JSO` · `JSO-421` ~ `JSO-438`） |
| **本地仓库 / 同构参考** | `/Users/jsonlee/Projects/Web/blog`（只读审计）/ `/Users/jsonlee/Projects/ruum-site`（已实测 `astro@^7.4.13` + `@astrojs/cloudflare@^14.4.10` + `vp v1.8.0`） |
| **架构设计与红队审校** | `task-planner`（Author） × `arch-redteam`（Round 1 `REVISE-PROPOSAL` → Round 2 `PASS`） |
| **Linear 文档同步状态** | `docs_pending_root_sync: true`（由 `root` 同步至 Linear Project `blog` Documents 面板） |

---

## 1. 总体架构拓扑与核心不变量

```mermaid
flowchart TB
    subgraph Edge["Cloudflare Edge (jsonlee12138.com)"]
        ASSETS["Static Assets (dist/client)\n/, /zh, /products, /weekly, /essays\n5x RSS XML, sitemap.xml, _redirects"]
        WORKER["Custom Worker Entrypoint (src/worker.ts)\n1. /admin* -> 404\n2. /api/presence/ws -> DO Upgrade\n3. /api/* -> Astro 7 handle()\n4. scheduled() -> Dual Cron"]
        DO["Durable Object: CursorRoom\n(new_sqlite_classes + WebSocket Hibernation)"]
        D1[("Cloudflare D1 (SQLite)\n9 ANSI-SQL Tables · RFC 9562 UUID v7")]
        AI["Cloudflare Workers AI (env.AI)\n(Primary Cloud LLM) / ADK HTTP Slot"]
    end

    subgraph External["External Services (Server-Side Only)"]
        OAUTH["GitHub & Google OAuth 2.0 + PKCE"]
        TS["Cloudflare Turnstile Verify"]
        GH["GitHub Discussions GraphQL API\n(Fine-grained Read Token)"]
        RESEND["Resend Email API\n(HMAC-SHA256 Signed Actions)"]
        ADK["Future Cloud ADK Service\n(MODERATION_PROVIDER=adk_http)"]
    end

    CLIENT["Browser (Astro 7 Static + React 19 Islands\n+ ClientRouter View Transitions)"] -->|Static HTML / CSS / JS| ASSETS
    CLIENT -->|WSS /api/presence/ws| WORKER
    CLIENT -->|REST /api/comments & /api/auth/*| WORKER
    WORKER -->|Strip X-Presence-* & Forward| DO
    WORKER <--> D1
    WORKER -->|ctx.waitUntil Async Moderation| AI
    WORKER -.->|Optional Switch| ADK
    WORKER <--> OAUTH
    WORKER <--> TS
    WORKER -->|SWR Cache Refresh| GH
    WORKER -->|Anti-Storm Alerts & Quiet Digest| RESEND
    OWNER["Owner Inbox / Future Ops Bot"] -->|2-Step HMAC GET->POST / Bearer API Key| WORKER
```

### 不可妥协工程硬不变量（Hard Invariants）
1. **零 CMS / 零 `/admin` / 零根路径 JS 跳转**：纯 Git Markdown/MDX 静态直出 `/`（en）与 `/zh`（zh），Edge 层对 `/admin` 及 `/admin/*` 硬拦截返回 `404`。
2. **统一 `vp+`（Vite+ v1.8.0）+ `x18n` 质量门禁**：全量 PR 必须通过 `astro check && vp check && x18n check && vitest run && vp run build`。
3. **全表 RFC 9562 UUID v7 + ANSI-SQL 可迁移**：零 `AUTOINCREMENT`/`ROWID`/`GLOB`/`INSERT OR REPLACE`，支持未来无痛迁移至 PostgreSQL。
4. **并发与安全底线**：单 `batch()` `claim_id` 门控防审批重放、域隔离幂等键先于 Turnstile、乐观锁防 AI 覆写人工终态、防扫描器双段确认、零 DOM 纯边缘 XSS 清洗。

---

## 2. 工程拓扑、安全归档、Astro 7 + DO 共存与 `x18n`（`JSO-425` / `JSO-426`）

### 2.1 旧仓 `archive/v1` 安全归档协议（经实地审计 `/Users/jsonlee/Projects/Web/blog`）

实地只读审计确认：旧仓 `HEAD = c8770a1`，工作区存在已追踪 `apps/cms/.next/*` 删除脏态、`docs/PRD.md` 与 `docs/ARCHITECTURE.md` 未追踪文件，以及遗留的 `.github/workflows/deploy.yml`（GitHub Pages 部署流）。归档必须严格按以下顺序执行，**规避同名 branch/tag refspec 冲突与误删 `docs/`**：

```bash
# 1. 零污染直接从不可变 HEAD 创建 archive/v1 分支与独立命名 Annotated Tag v1-archive
git branch archive/v1 HEAD
git tag -a v1-archive HEAD -m "Archive v1 (Payload CMS + Next.js + Astro 5)"

# 2. 使用完整 refspec 推送远端（彻底避免 branch 与 tag 同名触发 matches more than one）
git push origin refs/heads/archive/v1 refs/tags/v1-archive

# 3. 核验远端留底成功后再清理
git ls-remote origin refs/heads/archive/v1 refs/tags/v1-archive
```

随后在当前重构分支执行原地清理：
- 先 `git checkout -- apps/` 恢复 `.next` 脏删除，再用 `git rm -rf` 清除 `apps/`、`packages/`、`turbo.json`、`vercel.json`、`pnpm-workspace.yaml`、`package-lock.json`、`pnpm-lock.yaml`、`.github/workflows/deploy.yml`，并删除残余非受控目录（`.planning/`、`.ccb/`、`.playwright-mcp/`、`.astro/`）；
- **强制白名单保留**：`docs/PRD.md`、`docs/ARCHITECTURE.md`、`LICENSE`、`.git/`；
- 新建 `.github/workflows/ci-deploy.yml` 执行 `astro check && vp check && x18n check && vitest run && vp run build` 与 Cloudflare Workers `wrangler deploy`（彻底停用旧 GitHub Pages 工作流）。

### 2.2 Cleanest 单仓目录拓扑

```text
blog/
├── docs/
│   ├── PRD.md
│   └── ARCHITECTURE.md
├── migrations/
│   └── 0001_initial_schema.sql          # Phase 3 ANSI-SQL + UUID v7 DDL
├── public/
│   ├── _redirects                       # 精确重定向（/en -> /，/blog/* -> /essays）
│   ├── favicon.svg
│   ├── images/products/                 # 真实暗色/浅色产品截图（WebP + PNG）
│   └── media/slots/                     # 预留 Rive .riv / Blender .webm
├── src/
│   ├── worker.ts                        # 统一 Cloudflare Worker 入口
│   ├── durable-objects/
│   │   └── cursor-room.ts               # CursorRoom extends DurableObject
│   ├── content.config.ts                # Astro 7 Content Layer Zod Schemas
│   ├── content/
│   │   ├── products/{en,zh}/*.mdx
│   │   ├── weekly/*.mdx
│   │   └── essays/*.mdx
│   ├── locales/
│   │   ├── en/{common,home,products,editorial,cursors,comments}.json
│   │   └── zh/{common,home,products,editorial,cursors,comments}.json
│   ├── i18n/
│   │   ├── index.ts                     # 类型安全 t()、双语路由、translationKey 映射
│   │   ├── types.ts                     # 递归点分 Key 联合类型与插值参数推导
│   │   └── react.ts                     # 命名空间切片传递（保持完整点分 Key）
│   ├── styles/
│   │   ├── tokens.css                   # Glossy Mirror Black / Light Reading Tokens
│   │   ├── mirror.css                   # 1px Specular Rim Highlight & Sheen
│   │   └── crt.css                      # CRT Scanline & Phosphor Boot CSS
│   ├── layouts/
│   │   ├── BaseLayout.astro             # 零 FOUC + CRT 2.6s 保险丝 + ClientRouter + CursorLayer
│   │   └── ReadingLayout.astro          # antfu.me 级安静阅读栏（68ch + TOC + 评论挂载点）
│   ├── components/
│   │   ├── visual/ProductVisualStage.tsx
│   │   ├── boot/CrtBootOverlay.tsx
│   │   ├── cursors/{CursorLayer.tsx,CursorPanel.tsx,ambient-engine.ts,ws-client.ts}
│   │   └── comments/{UnifiedComments.tsx,CommentForm.tsx,AuthButtons.tsx}
│   ├── lib/
│   │   ├── uuid7.ts                     # RFC 9562 Section 6.2 Method 1 单调 UUID v7
│   │   ├── presence/upgrade.ts          # WS Upgrade 鉴权与 X-Presence-* 头剥离
│   │   ├── security/{turnstile.ts,hmac.ts,oauth.ts,session.ts,sanitize.ts,rate-limit.ts,csrf.ts}
│   │   ├── db/{comments.ts,users.ts,moderation.ts,github-cache.ts,audit.ts}
│   │   ├── github/discussions.ts        # GitHub GraphQL 边缘代理 + SWR
│   │   └── moderation/{types.ts,cloud-llm.ts,adk-http.ts,pipeline.ts,resend.ts,scheduled.ts}
│   └── pages/
│       ├── index.astro
│       ├── products/{index.astro,[slug].astro}
│       ├── weekly/{index.astro,[slug].astro,rss.xml.ts}
│       ├── essays/{index.astro,[slug].astro}
│       ├── rss.xml.ts
│       ├── en/rss.xml.ts
│       ├── zh/{index.astro,products/index.astro,products/[slug].astro,weekly/index.astro,weekly/[slug].astro,weekly/rss.xml.ts,essays/index.astro,essays/[slug].astro,rss.xml.ts}
│       ├── sitemap.xml.ts
│       ├── robots.txt.ts
│       └── api/
│           ├── health.ts                # export const prerender = false（P1 起锁定混合 Worker 产物）
│           ├── auth/{github.ts,google.ts,callback/[provider].ts,me.ts,logout.ts}
│           ├── comments/{index.ts,moderation-action.ts}
│           └── ops/moderation/{pending.ts,stats.ts,comments/[id].ts,comments/[id]/decision.ts}
├── tests/
├── astro.config.mjs
├── vite.config.ts
├── uno.config.ts
├── x18n.config.ts
├── wrangler.jsonc
├── tsconfig.json
└── package.json
```

### 2.3 Astro 7（`@astrojs/cloudflare@14`）+ Durable Object 共存构建契约

基于 `/Users/jsonlee/Projects/ruum-site/node_modules/@astrojs/cloudflare@14.4.10` 源码实证的关键设计：

1. **显式 `session: false`**：`@astrojs/cloudflare@14` 在 `session !== false` 时会自动注入 `SESSION` KV 绑定，导致未配置 KV 时部署失败；本项目使用自研 D1 `user_sessions`，故必须显式关闭 `session: false`。
2. **避免 `assetsOnly` 吞掉自定义 Worker**：适配器对 `@cloudflare/vite-plugin` 传入 `assetsOnly: () => _buildOutput === "static"`。保持 `output: "static"`（全部内容/RSS 页静态预渲染，零 Worker 冷启），同时自 Phase 1 起保留 `src/pages/api/health.ts`（`export const prerender = false`），强制 `_buildOutput === "server"`，确保 `dist/server/entry.mjs` 与 `src/worker.ts` 始终产出。
3. **运行时环境变量读取**：在 Astro API 路由中统一通过 `import { env } from "cloudflare:workers"` 访问绑定（非旧版 `Astro.locals.runtime.env`）；所有核心逻辑函数接收显式 `env` 参数以便 Vitest 依赖注入单测。
4. **Workers Free Plan Durable Object 迁移**：强制使用 `new_sqlite_classes: ["CursorRoom"]`（避免旧 `new_classes` 触发 Cloudflare Free Plan 错误 code `10097`）。

#### `astro.config.mjs`
```js
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import UnoCSS from "@unocss/astro";
import { X18nDevtools } from "@x18n/devtools/vite";

const isAstroDev = process.argv.includes("dev");

export default defineConfig({
  site: process.env.SITE_URL || "https://jsonlee12138.com",
  output: "static",
  session: false,
  adapter: cloudflare({ imageService: "passthrough" }),
  integrations: [
    UnoCSS({ injectReset: true }),
    react(),
    mdx(),
  ],
  i18n: {
    defaultLocale: "en",
    locales: ["en", "zh"],
    routing: { prefixDefaultLocale: false },
  },
  vite: {
    plugins: isAstroDev ? [X18nDevtools()] : [],
  },
});
```
> **实证注记**：`@x18n/devtools@0.1.14/dist/vite.d.mts` 仅具名导出 `X18nDevtools`（无 default 导出），且用 `process.argv.includes("dev")` 精确门控，防止 `astro build`/`astro check` 未设 `NODE_ENV=production` 时误挂载 DevTools 插件。

#### 三阶段增量 `wrangler.jsonc` 演进（确保 Phase 1 即可零阻塞部署）

- **Phase 1（`JSO-425` 落地即部署）**：
  ```jsonc
  {
    "$schema": "node_modules/wrangler/config-schema.json",
    "name": "jsonlee-blog",
    "main": "./src/worker.ts",
    "compatibility_date": "2026-12-01",
    "assets": {
      "binding": "ASSETS",
      "directory": "./dist/client",
      "not_found_handling": "404-page",
      "run_worker_first": ["/api/*", "/admin", "/admin/*"]
    },
    "vars": {
      "SITE_ORIGIN": "https://jsonlee12138.com"
    }
  }
  ```
- **Phase 2（`JSO-430` 增量追加）**：
  ```jsonc
  "durable_objects": {
    "bindings": [{ "name": "CURSOR_ROOM", "class_name": "CursorRoom" }]
  },
  "migrations": [
    { "tag": "v1", "new_sqlite_classes": ["CursorRoom"] }
  ]
  ```
- **Phase 3（`JSO-433` 执行 `wrangler d1 create jsonlee-blog-db` 拿到真实 `database_id` 后增量追加）**：
  ```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "jsonlee-blog-db",
      "database_id": "<REAL_PROVISIONED_D1_ID>",
      "migrations_dir": "migrations"
    }
  ],
  "ai": { "binding": "AI" },
  "triggers": { "crons": ["*/15 * * * *", "0 1 * * *"] },
  "vars": {
    "SITE_ORIGIN": "https://jsonlee12138.com",
    "GITHUB_REPO": "JsonLee12138/jsonlee12138.github.io",
    "MODERATION_PROVIDER": "cloud_llm",
    "LLM_PROVIDER_MODE": "workers_ai",
    "DIGEST_CRON_ENABLED": "true"
  }
  ```

#### `src/worker.ts`（统一 Worker 入口）
```ts
import { handle } from "@astrojs/cloudflare/handler";
export { CursorRoom } from "./durable-objects/cursor-room"; // Phase 2 起导出
import { handlePresenceUpgrade } from "./lib/presence/upgrade";
import { runScheduledMaintenance } from "./lib/moderation/scheduled";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // 1. 强制零 /admin 硬防线
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
      return new Response("Not Found", {
        status: 404,
        headers: { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" },
      });
    }
    // 2. 实时光标 WS 升级直通 DO（绕过 Astro 响应包装以保留 101 Switching Protocols）
    if (url.pathname === "/api/presence/ws") {
      return handlePresenceUpgrade(request, env);
    }
    // 3. 其余路由委托给 Astro 7 官方 handler
    return handle(request, env, ctx);
  },
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledMaintenance(controller, env));
  },
} satisfies ExportedHandler<Env>;
```

#### `vite.config.ts` 与 CI 门禁
- 使用 `import { defineConfig } from "vite-plus"` 配置 `fmt`（`oxfmt`）与 `lint`（`oxlint`），`ignorePatterns` 统一排除 `dist/**`、`.astro/**`、`.wrangler/**`、`**/*.astro`（`.astro` 文件由 `astro check` 负责校验）。
- 门禁命令：`astro check && vp check && x18n check && vitest run && vp run build`。
- **`P1-S1` 必检产物断言**：构建后确认 `dist/server/entry.mjs` 存在（未退化为 `assetsOnly`），且 `dist/server/wrangler.json` 中不包含 `SESSION` KV 绑定。

### 2.4 `x18n` 多语言治理与 Astro 7 / React 19 轻量运行时

- **标准 Locale 文件结构**：`src/locales/{en,zh}/{common,home,products,editorial,cursors,comments}.json`（嵌套深度 `<= 2`，插值占位符统一 `{param}`）。
- **`x18n.config.ts`**：
  ```ts
  import { defineConfig } from "@x18n/core";

  export default defineConfig({
    sourceLocale: "en",
    locales: ["en", "zh"],
    namespace: { separator: "." },
    resources: [{ pattern: "src/locales/{locale}/{namespace}.json" }],
    usage: {
      calls: [{ callee: ["t", "i18n.t"] }],
    },
  });
  ```
- **统一完整点分 Key 契约与轻量运行时（~70 LOC，零 `i18next` 冗余体积）**：
  - `src/i18n/index.ts` 静态导入各命名空间 JSON，用 TypeScript 递归模板字面量推导出 `MessageKey`（如 `"common.nav.products"`、`"cursors.panel.hideOthers"`）与 `ParamsOf<K>`。
  - **严格规则**：无论是 `.astro` 模板还是 React 19 Islands（`.tsx`），**全部调用完整点分字面量 Key**（例如 `t("cursors.panel.hideOthers")`），绝不在 React Island 中使用去前缀缩略 Key，保证 `x18n check` AST 静态扫描 100% 准确（缺键、未用键、占位符不一致、源文变更过期翻译零误报、零漏报）。
  - **React Island 体积与水合一致性**：通过 `pickNamespaceMessages(locale, "cursors")` 向 Island 仅传递该命名空间的完整点分 Key 子字典（如 `{ "cursors.panel.hideOthers": "Hide others", ... }`），客户端 JS 不打包无关命名空间；且完全基于服务端注入的 `locale` 渲染，严禁读 `navigator.language`，彻底消除 React 19 Hydration Mismatch。
- **零 JS 跳转路由、SEO 与精确重定向**：
  - `/`（`lang="en"`）与 `/zh`（`lang="zh-CN"`）均为预渲染静态 HTML（HTTP 200），注入 `canonical`、`hreflang="en"`、`hreflang="zh"`、`hreflang="x-default"`，零 `window.location.replace`、零 `<meta http-equiv="refresh">`。
  - `public/_redirects` 仅声明精确规则（**严禁 `/en/*` 通配符劫持 `/en/rss.xml`**）：
    ```text
    /en / 301
    /en/ / 301
    /blog/* /essays 301
    ```
  - 单语文章语言切换：构建期由 `translationKey` 生成映射表；有译文跳译文，无译文平滑跳转目标语言栏目列表页（如 `/zh/weekly`），绝不 404。

---

## 3. 钢琴镜面黑视觉系统、CRT 开机、动效插槽与内容模型（`JSO-426` ~ `JSO-429`）

### 3.1 Glossy Mirror Black 设计 Token 与零 FOUC

- **纯黑抛光镜面（拒绝发灰发雾磨砂黑）**：
  - Dark（默认 `data-theme="dark"`）：
    - `--bg-canvas: #000000`、`--bg-surface: #050507`、`--bg-elevated: #0A0A0E`（严禁 `#1E1E24`/`#2A2A2E` 大面积雾面灰底）
    - `--border-rim-top: rgba(255, 255, 255, 0.22)`（1px 锐利顶边镜面高光）
    - `--border-hairline: rgba(255, 255, 255, 0.10)`
    - `--surface-sheen: linear-gradient(180deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.01) 30%, transparent 100%)`
    - `--text-primary: #F7F7F8`、`--text-secondary: #A6A8B1`、`--text-muted: #767A87`（WCAG AA `>= 4.7:1`）
    - `--accent-phosphor: #58F2B6`（克制用于 CRT 磷光与在线指示点）
  - Light（阅读模式 `data-theme="light"`）：
    - `--bg-canvas: #FAFAFA`、`--bg-surface: #FFFFFF`、`--bg-elevated: #F4F4F6`
    - `--border-hairline: rgba(0, 0, 0, 0.09)`、`--border-rim-top: rgba(0, 0, 0, 0.16)`
    - `--text-primary: #09090B`、`--text-secondary: #484B54`、`--text-muted: #636773`（WCAG AA `>= 4.8:1`）
- **排版与动静分层**：
  - Display Serif（`Instrument Serif` / `Newsreader` + `"Songti SC", "Noto Serif SC", serif`）用于首页宣言与大标题；Body Sans（`Inter` + `"PingFang SC", sans-serif`）用于正文；Metadata Mono（`Maple Mono` + `"Maple Mono NF CN"`）用于 BIOS、期号、坐标与代码（统一 `font-display: swap`）。
  - `ReadingLayout.astro`（`/weekly/[slug]`、`/essays/[slug]`）：完全关闭装饰光效与指针微倾，68ch 居中安静阅读栏 + 1.8 行高 + 目录 + 底部评论挂载点。

### 3.2 80/90s CRT 开机状态机与 `<head>` 内联 2.6s 硬保险丝（`JSO-427`）

- **状态机**：`IDLE` → `POWER_ON`（0–350ms 水平磷光展开）→ `BIOS_POST`（350–1450ms 4 行等宽自检）→ `MIRROR_WIPE`（1450–2000ms 锐利镜面扫光淡出）→ `DONE`（卸载 DOM）。
- **零 SEO 损耗 + 零永久黑屏风险**：
  - 静态 HTML 首字节完整包含全部语义 DOM（严禁 `display: none` 藏正文）。
  - `<head>` 同步内联 `<script is:inline>` 同时负责零 FOUC 主题恢复、CRT 资格判断与 **2.6s 硬保险丝**（即使 React Island 脚本加载失败也绝不永久黑屏）：
    ```html
    <script is:inline>
      (function () {
        try {
          var saved = localStorage.getItem("blog:theme");
          var theme = saved === "light" || saved === "dark" ? saved : "dark";
          document.documentElement.dataset.theme = theme;
          var meta = document.querySelector('meta[name="theme-color"]');
          if (meta) meta.setAttribute("content", theme === "dark" ? "#000000" : "#fafafa");

          var skip = navigator.webdriver
            || /bot|crawl|spider|slurp|bingpreview|mediapartners|lighthouse|headlesschrome|pagespeed|gtmetrix/i.test(navigator.userAgent || "")
            || window.matchMedia("(prefers-reduced-motion: reduce)").matches
            || sessionStorage.getItem("blog:boot:played") === "1";
          if (!skip) {
            document.documentElement.dataset.bootPending = "1";
            window.__blogBootFailsafe = window.setTimeout(function () {
              delete document.documentElement.dataset.bootPending;
            }, 2600);
          }
        } catch {}
      })();
    </script>
    ```
  - View Transitions 同步：监听 `astro:before-swap`，把当前 `data-theme` 复制到 `event.newDocument.documentElement.dataset.theme` 并移除 `data-boot-pending`。
  - 任意点击、滚动或按键在 `<= 150ms` 内淡出并写 `sessionStorage.setItem("blog:boot:played", "1")`；页脚 `Replay Boot` 派发 `blog:boot:replay` 事件，具备防重入锁与主题/焦点恢复。

### 3.3 Rive / Blender 标准动效插槽（`JSO-428`）与 Content Collections + 5 路 RSS（`JSO-429`）

- **`<ProductVisualStage />`**：固定 `aspect-ratio`（默认 `16/10`，保证 `CLS = 0`）；支持 `css-specular`（Phase 1 默认纯代码高光 + 真实暗色截图）、`rive`（视口内动态 `import("@rive-app/canvas-lite")`，Phase 1 打包 0 KB，资产上限 `<= 250KB`）、`video-sequence`（`<video muted loop playsInline preload="none">`，离屏或隐藏标签页自动 `.pause()`，上限 `<= 1.5MB`）；`prefers-reduced-motion` 或异常无缝回退 `poster || screenshotDark`；浅色模式外裹精致深色镜面画框。
- **Astro 7 Content Collections（`src/content.config.ts`）**：`products`（必填 `screenshotDark` 杜绝假封面）、`weekly`（含结构化 `picks[]` 供 Agent PR 协作，投稿链接统一跳本仓 GitHub Issues/Discussions）、`essays`；生产路由与 RSS 统一过滤 `draft !== true`。
- **5 路 RSS 2.0 端点**：`/rss.xml`、`/en/rss.xml`、`/zh/rss.xml`、`/weekly/rss.xml`、`/zh/weekly/rss.xml`（`Content-Type: application/xml; charset=utf-8`，空集输出合法空 `<channel>`，`<head>` 注入自动发现 `<link rel="alternate" type="application/rss+xml">`）。

---

## 4. 实时多人自定义虚拟光标协议（`JSO-430` / `JSO-431` / `JSO-432`）

### 4.1 Durable Objects + WebSocket Hibernation 协议与防伪造安全契约（`JSO-430`）

1. **Worker 升级拦截与防头伪造（`src/lib/presence/upgrade.ts`）**：
   - 强制校验 `request.headers.get("Upgrade")?.toLowerCase() === "websocket"` 与 `Origin` 匹配白名单（`env.SITE_ORIGIN` 或开发态 `localhost`）。
   - **剥离入站内部头**：构造转发请求前**必须遍历删除所有大小写不敏感的入站 `X-Presence-*` 请求头**，再由 Worker 服务端写入可信头：
     - `X-Presence-Ip-Hash`：`HMAC_SHA256(IP_HASH_SECRET, CF-Connecting-IP).slice(0, 16)`
     - `X-Presence-Auth-User`：若 `blog_session` Cookie 在 D1 `user_sessions` 验证有效且未吊销/过期，写入 JSON `{ userId, displayName }`（客户端无法伪造 `auth: true`）。
   - 路由至全局单房 `env.CURSOR_ROOM.idFromName("living-room-v1")`。
2. **WebSocket Hibernation 零唤醒心跳与状态恢复（`src/durable-objects/cursor-room.ts`）**：
   - `constructor(ctx, env)`：
     - `this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))` — 保活心跳不唤醒 DO。
     - 遍历 `this.ctx.getWebSockets()` 调用 `ws.deserializeAttachment()` 重建内存态。
   - **过载与单 IP 并发限制**：单房硬上限 `MAX_ROOM_CONNECTIONS = 500`（超限返回 `503`，客户端静默降级至本地温和游走）；单 `ipHash` 并发连接上限 `5`（超限返回 `429`）。
   - `CursorAttachment`（严格 `< 256 bytes`）：`{ sid, ipHash, style, color, name, auth, route, section, lastActiveAt, x, y }`。`hello` / `route` / `pref` 立即 `serializeAttachment()`；高频 `move` 仅更新内存并按 5s 节流惰性刷新 Attachment。
3. **防滥用限频与 Top-K 防 O(N²) 扇出风暴**：
   - 单消息体上限 `512 bytes`（超限关闭 `1009`）。
   - 滑动窗口限频：`<= 20 msg/s`（突发 25）；轻度超限静默丢弃 `move`，10 秒内累计违规 `> 50` 次或非法 JSON `> 5` 次即 `ws.close(1008, "rate_limited")`。
   - **Top-K 活跃集广播**：按路由维护最近活跃 Top-8 集合（同路由不足 8 人时由全局活跃补足）；仅当发送者处于活跃 Top-8 内才广播 `move` 帧；高在线（`> 64` 连接）时按同路由分桶定向广播，杜绝 O(N²) 风暴。
4. **协议帧（JSON v1）**：
   - Client → Server：`"ping"`、`{ t: "hello", route, section, os, pref? }`、`{ t: "move", x, y }`（66ms/15Hz 节流，归一化相对主内容区坐标；隐藏标签页或静止 >3s 停发）、`{ t: "route", route, section }`（250ms 去抖）、`{ t: "pref", style?, color?, name? }`。
   - Server → Client：`{ t: "welcome", self, peers, onlineCount }`、`{ t: "join"|"update", peer }`、`{ t: "leave", sid }`、`{ t: "move", sid, x, y }`。

### 4.2 View Transitions 跨页不断连、自定义面板与冷启动兜底（`JSO-431` / `JSO-432`）

- **跨页持久连接**：`BaseLayout.astro` 启用 `<ClientRouter />` 并以 `transition:persist="cursor-layer"` 挂载 `<CursorLayer client:idle />`；WebSocket 与指数退避重连（`1s → 30s` + ±20% jitter）托管于模块单例 `ws-client.ts`，切页仅响应 `astro:page-load` 发送轻量 `route` 帧，零重建连接；断连或被防火墙拦截时静默降级不弹报错 Toast。
- **唯一样式/配色分配与昵称边界**：8 样式 × 10 纯黑高对比色板（浅色模式自动映射适配色）；优先分配未占用样式，样式满后错开颜色；未登录仅用公开 UA OS 家族提示 + 温和词库（严禁读取或伪称系统用户名）；自定义昵称双端去控制字符/零宽字符、截断 `1..20` 字符、纯文本渲染。
- **同屏 6~8 上限与 5~6 冷启动温和游走**：
  - 桌面端硬上限 `8`（移动端 `< 768px` 收紧至 `4`），按「同路由优先 > 最近活跃」裁剪；容器严格 `pointer-events: none`、`z-index: 30`（低于顶栏/浮窗/评论框）。
  - 冷启动兜底在客户端零成本运行（零 DO 空闲唤醒）：桌面目标 `5~6`（移动 `3`），基于页面真实 `[data-cursor-section]` 锚点生成三次贝塞尔曲线 + 1.2s–3.8s 自然阅读停顿；真实访客加入时多余模拟光标在 400ms 内平滑淡出让位。
  - 开启「隐藏他人光标」（`localStorage: blog:cursors:hidden = "1"`）或 `prefers-reduced-motion: reduce` 时立即隐藏并停止 `requestAnimationFrame` 循环（零 CPU 消耗）。

---

## 5. RFC 9562 UUID v7 跨库 Schema、评论、云端 AI/ADK 审核与邮箱后台（`JSO-433` ~ `JSO-438`）

### 5.1 RFC 9562 Section 6.2 Method 1 单调 UUID v7 与 9 表 ANSI-SQL Schema（`JSO-433`）

- **`src/lib/uuid7.ts`**：纯 Web Crypto（`crypto.getRandomValues`），进程内维护 `(lastMs, seq)`（12-bit 专有递增位 `rand_a`）：
  - `nowMs > lastMs`：`lastMs = nowMs`，`seq = randomUint12() & 0x07ff`（确保同毫秒至少 2,048 次无溢出递增）；
  - `nowMs <= lastMs`（同毫秒并发或隔离体时钟回拨）：`seq += 1`；若 `seq > 0x0fff`，则 `lastMs += 1` 且 `seq = 0`（单调借位绝不倒退）。
  - 输出严格匹配 `^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`。

#### `migrations/0001_initial_schema.sql`（9 表完整 ANSI-SQL DDL）

```sql
-- Dialect: ANSI-SQL compatible (Cloudflare D1 / SQLite -> PostgreSQL zero-rewrite target)

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  email_hash TEXT,
  role TEXT NOT NULL DEFAULT 'reader' CHECK (role IN ('reader', 'owner')),
  cursor_pref_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE oauth_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_user_id TEXT NOT NULL,
  provider_username TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_oauth_provider_uid UNIQUE (provider, provider_user_id)
);
CREATE INDEX idx_oauth_user_id ON oauth_identities (user_id);

CREATE TABLE user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  CONSTRAINT uq_user_sessions_token_hash UNIQUE (token_hash)
);
CREATE INDEX idx_user_sessions_user_active ON user_sessions (user_id, expires_at);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  content_slug TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('weekly', 'essays', 'products')),
  locale TEXT NOT NULL CHECK (locale IN ('en', 'zh')),
  parent_id TEXT REFERENCES comments(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_type TEXT NOT NULL CHECK (author_type IN ('anonymous', 'github', 'google')),
  author_name TEXT NOT NULL,
  author_email_hash TEXT,
  body_markdown TEXT NOT NULL,
  body_sanitized_html TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'deleted')),
  moderation_state TEXT NOT NULL DEFAULT 'queued' CHECK (moderation_state IN (
    'queued', 'ai_approved', 'ai_rejected', 'need_human', 'degraded_pending',
    'human_approved', 'human_rejected', 'human_deleted'
  )),
  ip_hash TEXT NOT NULL,
  turnstile_verified INTEGER NOT NULL DEFAULT 0 CHECK (turnstile_verified IN (0, 1)),
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CONSTRAINT uq_comments_idempotency_key UNIQUE (idempotency_key)
);
CREATE INDEX idx_comments_slug_status_created ON comments (content_slug, status, created_at);
CREATE INDEX idx_comments_moderation_queue ON comments (status, moderation_state, created_at);
CREATE INDEX idx_comments_parent_id ON comments (parent_id);

CREATE TABLE moderation_jobs (
  id TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('cloud_llm', 'adk_http')),
  provider_version TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVE', 'NEED_HUMAN', 'REJECT', 'ERROR')),
  confidence REAL,
  categories_json TEXT,
  reason TEXT,
  latency_ms INTEGER NOT NULL,
  error_message TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_mod_jobs_comment_created ON moderation_jobs (comment_id, created_at);

CREATE TABLE moderation_action_tokens (
  id TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approve', 'reject', 'delete')),
  token_hash TEXT NOT NULL,
  claim_id TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  CONSTRAINT uq_mod_tokens_hash UNIQUE (token_hash)
);
CREATE INDEX idx_mod_tokens_comment_action ON moderation_action_tokens (comment_id, action);
CREATE INDEX idx_mod_tokens_claim ON moderation_action_tokens (id, claim_id);
CREATE INDEX idx_mod_tokens_expires ON moderation_action_tokens (expires_at);

CREATE TABLE github_discussion_cache (
  id TEXT PRIMARY KEY,
  content_slug TEXT NOT NULL,
  discussion_term TEXT NOT NULL,
  discussion_number INTEGER,
  discussion_url TEXT,
  comments_json TEXT NOT NULL,
  etag TEXT,
  fetched_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_gh_cache_slug UNIQUE (content_slug)
);
CREATE INDEX idx_gh_cache_expires ON github_discussion_cache (expires_at);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'ai_moderator', 'owner_email', 'ops_bot')),
  actor_ref TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_target ON audit_logs (target_type, target_id, created_at);

CREATE TABLE rate_limit_windows (
  id TEXT PRIMARY KEY,
  bucket_key TEXT NOT NULL,
  window_start TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_rate_limit_bucket UNIQUE (bucket_key)
);
CREATE INDEX idx_rate_limit_expires ON rate_limit_windows (expires_at);
```

- **PostgreSQL 迁移类型映射**：`id`/`*_id`/`claim_id` `TEXT` → `UUID`、`*_at`/`window_start` `TEXT` → `TIMESTAMPTZ`、`turnstile_verified INTEGER` → `BOOLEAN`、`*_json TEXT` → `JSONB`、`confidence REAL` → `DOUBLE PRECISION`；其余约束与索引 100% 通用。
- **静态 SQL 审计单测**：Vitest 扫描 `migrations/*.sql` 与 `src/lib/db/*.ts`，硬拦截 `AUTOINCREMENT`、`ROWID`、`GLOB`、`MATCH`、`INSERT OR REPLACE`，并在 `PRAGMA foreign_keys = ON` 下实测外键与 `CHECK` 约束。

### 5.2 Turnstile、GitHub/Google OAuth、域隔离幂等与零陈旧评论流（`JSO-434` / `JSO-435`）

1. **OAuth 2.0 + PKCE（GitHub & Google，严禁微信/抖音）**：
   - `GET /api/auth/{github|google}` 生成 32B `state` + 32B `code_verifier`（`S256`）+ 严格相对路径 `returnTo`（拒 `//` 与外域防 Open Redirect），签发 10 分钟 `HttpOnly; Secure; SameSite=Lax` Cookie `blog_oauth_tx`。
   - Callback 常量时间校验 `state` → 立即销毁 `blog_oauth_tx` → 换 token 拉资料 → **严格按 `(provider, provider_user_id)` upsert（严禁按未核验邮箱跨 Provider 合并）** → 写 `user_sessions`（存 `SHA-256(token)`）→ 签发 30 天 `blog_session` Cookie（`HttpOnly; Secure; SameSite=Lax; Path=/`）。
   - `POST /api/auth/logout` 校验同源 `Origin` 后写入 `user_sessions.revoked_at` 并清 Cookie。
2. **`POST /api/comments` 严格执行顺序（解决 Turnstile 一次性令牌冲突与跨用户幂等泄露）**：
   1. 校验同源 `Origin` + Zod 参数 + `Idempotency-Key` 长度 `16..128` 字符；
   2. 计算**域隔离幂等摘要**：`scopedKey = SHA256("${actorScope}:${contentSlug}:${rawKey}")`（登录为 `user:${userId}`，匿名取 `anon:${ipHash}`）；
   3. **先查同域幂等**：命中则直接返回最小回执 `{ id, status, moderationState }`（`200 OK`，绝不泄露其他内部字段，且不重复消耗一次性 Turnstile Token）；
   4. **原子固定时间片限流（`rate_limit_windows`）**：`bucket_key` 显式带时间片（如 `comment:10m:${ipHash}:${Math.floor(nowMs/600000)}`、`comment:1h:${ipHash}:${Math.floor(nowMs/3600000)}`），`ON CONFLICT(bucket_key) DO UPDATE` 在 `expires_at <= excluded.window_start` 时**同步归 `1` 并刷新 `window_start`/`expires_at`**，`RETURNING hit_count, expires_at`；超限（5/10m 或 15/1h）返回 `429` + `Retry-After`；
   5. **Turnstile 服务端校验**：`siteverify`（5s 超时）+ 核验 `hostname` 匹配 `SITE_ORIGIN`，失败返回 `403`；
   6. **回复深度 & 边缘零 DOM XSS 清洗**：若带 `parentId` 校验父评论存在、同 `content_slug`、`approved`、`deleted_at IS NULL` 且 `parent.parent_id IS NULL`（限 2 层）；先全量转义 HTML 实体再经受限内联 Markdown 仅输出白名单标签（`p, br, strong, em, code, pre, blockquote, ul, ol, li, a`），`a[href]` 仅放行 `^https?://` 并强加 `rel="noopener noreferrer ugc nofollow" target="_blank"`；
   7. **防并发双插**：`INSERT INTO comments ... ON CONFLICT(idempotency_key) DO NOTHING`；若 `changes === 0` 则回查返回最小回执且不重复投递审核；否则 `ctx.waitUntil(runModerationPipeline(comment, env))` 并返回 `202 Accepted`。
3. **融合读路径 `GET /api/comments?slug=<type>/<slug>`（零陈旧缓存）**：
   - 浏览器零直连 `github.com`/`giscus.app`。
   - **禁止对 `/api/comments` 整包使用 `caches.default`**：响应头强制 `Cache-Control: no-store`，确保站长审批/删评 0 秒即时生效！
   - 并行直查 D1 `comments`（仅 `status = 'approved' AND deleted_at IS NULL`）与 D1 `github_discussion_cache`（命中讨论 TTL 5 分钟，未建讨论负缓存 TTL 10 分钟防击穿）；缓存过期且距上次刷新 `>= 60s` 时以 `ctx.waitUntil()` 异步 SWR 刷新 GitHub GraphQL（5s 超时）并做同口径 XSS 白名单清洗；GitHub 异常降级返回最近快照或仅站内评论（`meta.githubDegraded = true`），绝不返回 `500`。

### 5.3 云端 7×24 异步 AI/ADK 审核状态机（`JSO-436`）

- **乐观锁防 AI 覆写人工终态**：
  ```sql
  UPDATE comments
  SET status = ?, moderation_state = ?, updated_at = ?
  WHERE id = ? AND status = 'pending' AND moderation_state = 'queued';
  ```
  无论 AI 结果何时返回，先落 `moderation_jobs`；若 `changes === 0`（站长已抢先审批/删除），绝不覆写人工终态，仅追加 `audit_logs` 记录 `ai_decision_skipped_human_override`。
- **Prompt Injection 隔离与低置信度下探**：待审文本包裹在 `<untrusted_comment>` 隔离段并强制 JSON Schema + Zod 校验；若 `decision === "APPROVE"` 但 `confidence < 0.75`，自动降级为 `NEED_HUMAN`。
- **双 Provider 零代码切换**：
  - `MODERATION_PROVIDER=cloud_llm`（默认）：支持 `LLM_PROVIDER_MODE=workers_ai`（默认原生 `env.AI`）或 `openai_compatible`（Gemini/DeepSeek/OpenAI）。
  - `MODERATION_PROVIDER=adk_http`：严格按 PRD Section 7.4 冻结契约发 `POST {ADK_MODERATION_ENDPOINT}`（`Authorization: Bearer`、`Idempotency-Key: <jobId>`、`AbortSignal.timeout(8000)`）。
- **Fail-Safe 与防孤儿卡死**：超时/5xx/畸形 JSON 100% 转为 `(status='pending', moderation_state='degraded_pending')` 并通知站长；`*/15 * * * *` Cron 扫描 `moderation_state = 'queued' AND created_at < now - 5min` 的孤儿评论并 CAS 转为 `degraded_pending` 补发告警（绝不在 `GET /api/ops/moderation/pending` 中执行写副作用）。

### 5.4 无 Admin 邮箱后台（双段 `claim_id` 原子审批）与 Headless API（`JSO-437`）

1. **防邮箱安全扫描器双段 HMAC-SHA256 审批**：
   - 发信时为评论生成 3 条 `moderation_action_tokens`（`approve`/`reject`/`delete`，7 天 TTL，仅存 `token_hash = SHA256(rawNonce)`）。
   - 签名：`sig = HMAC_SHA256_B64URL(EMAIL_ACTION_SECRET, "${tid}|${commentId}|${action}|${exp}|${nonce}")`。
   - **Step 1 `GET /api/comments/moderation-action`（纯只读零副作用）**：常量时间验签 + 核验库中未用/未作废/未过期（非法 `403`，过期/已消费 `410`）；返回钢琴镜面黑极简确认页（`Cache-Control: no-store`、`Referrer-Policy: no-referrer`、`X-Robots-Tag: noindex`），隐藏域透传参数与绑定完整载荷的 5 分钟二次确认签名 `confirmSig = HMAC_SHA256_B64URL(EMAIL_ACTION_SECRET, "confirm|${tid}|${commentId}|${action}|${exp}|${nonce}|${confirmExp}")`。
   - **Step 2 `POST /api/comments/moderation-action`（单 `batch()` `claim_id` 强门控原子消费）**：校验同源 `Origin` + 验签 `sig` 与 `confirmSig`；生成本次请求 `claimId = uuidv7()`，在单次 `env.DB.batch([...])` 中执行 4 条强门控 ANSI-SQL：
     1. `UPDATE moderation_action_tokens SET used_at = ?, claim_id = ? WHERE id = ? AND comment_id = ? AND action = ? AND token_hash = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ? AND NOT EXISTS (SELECT 1 FROM moderation_action_tokens t2 WHERE t2.comment_id = ? AND t2.used_at IS NOT NULL);`
     2. `UPDATE moderation_action_tokens SET revoked_at = ? WHERE comment_id = ? AND id != ? AND used_at IS NULL AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM moderation_action_tokens t_win WHERE t_win.id = ? AND t_win.comment_id = ? AND t_win.claim_id = ?);`
     3. `UPDATE comments SET status = ?, moderation_state = ?, updated_at = ?, deleted_at = ? WHERE id = ? AND EXISTS (SELECT 1 FROM moderation_action_tokens t_win WHERE t_win.id = ? AND t_win.comment_id = ? AND t_win.claim_id = ?);`
     4. `INSERT INTO audit_logs (id, actor_type, actor_ref, action, target_type, target_id, metadata_json, created_at) SELECT ?, 'owner_email', ?, ?, 'comment', ?, ?, ? WHERE EXISTS (SELECT 1 FROM moderation_action_tokens t_win WHERE t_win.id = ? AND t_win.comment_id = ? AND t_win.claim_id = ?);`
     - 仅当 `results[0].meta.changes === 1` 返回 `200 OK`；否则（并发双击/重放/已作废）4 条语句均命中 0 行、零副作用返回 `410 Gone`。
2. **Resend 防风暴配额与双 Cron 严格分流**：
   - 即时告警配额（经 `rate_limit_windows`）：**每小时 `<= 5` 封、每日 `<= 40` 封**；触达小时上限时第 5 封附防风暴提示，后续待审静默积攒至摘要或 Headless API 处理。邮件 HTML 严格实体转义。
   - `scheduled(controller, env)` **按 `controller.cron` 严格分支**：
     - `controller.cron === "*/15 * * * *"`：仅执行超 5 分钟孤儿 `queued` 挽救（无孤儿零发信，绝不误发日报）；
     - `controller.cron === "0 1 * * *"`（北京时间 09:00）：清理过期 `moderation_action_tokens`/`user_sessions`/`rate_limit_windows`，且当 `DIGEST_CRON_ENABLED === "true"` 且 24h 有新评或存在待审时发 1 封摘要（零活动静默）。
3. **Headless 审核 API（`/api/ops/moderation/*`）**：
   - 仅接受 `Authorization: Bearer <OPS_MODERATION_API_KEY>`（常量时间 SHA-256 摘要比对，零 Cookie 回退），错误一律 `401`。
   - `GET /api/ops/moderation/pending`（严格纯只读，标注 `isStaleQueued`）、`GET /api/ops/moderation/comments/:id`、`POST /api/ops/moderation/comments/:id/decision`（单 `batch()` 同步吊销未用邮件令牌并写 `audit_logs` `actor_type = 'ops_bot'`）、`GET /api/ops/moderation/stats`。

---

## 6. PRD 第 13 节 3 项开放问题的 CTO 明确推荐

| # | 开放问题 | CTO 首推结论 | 核心依据与兜底 |
| --- | --- | --- | --- |
| **1** | **Phase 3 默认云端 AI 审核模型选型** | **首选 Cloudflare Workers AI（原生 `env.AI` 绑定，`@cf/meta/llama-3.3-70b-instruct-fp8-fast` / `@cf/qwen/qwen2.5-7b-instruct-fp8` JSON Schema）**；保留 `openai_compatible` HTTP 通道（Gemini Flash / DeepSeek）与标准 `adk_http` 通道 | Free/Paid 均含 **10,000 Neurons/日免费额度**（~200–300 条评论/日 $0/月），边缘同机房低延迟、零额外账单管理；额度耗尽或超时自动降级 `degraded_pending` + 邮件通知 |
| **2** | **首批 `Products` 暗色真图来源与 `Jolio` 信息** | **混合真图来源 + `Jolio` 首推 Option A（先上 3 款，真图就绪 5 分钟 PR 补入）**：<br>• `Ruum`：直接复用已核实本地 `/Users/jsonlee/Projects/Ruum/assets/screenshot.png` 转 WebP；<br>• `Tuulik`（`/Users/jsonlee/Projects/Tuulik`）与 `Lernstoff`（`/Users/jsonlee/Projects/lernstoff-wiki`）：仓库暂缺截图，由主人提供或 `P1-S4` 期实机截取 `1600×1000` 暗色真图存 `public/images/products/`；<br>• `Jolio`：本地 `/Users/jsonlee/Projects` 无对应仓库，为严守 PRD「零假封面占位图」红线，首推 Phase 1 先上 `Ruum`/`Tuulik`/`Lernstoff`，待 `Jolio` 文案/外链/真图确认后单 PR 补入（或主人现在即提供素材则同步上线） | 既 100% 守住零假图红线，又不阻塞 `P1-S4` 整条交付链 |
| **3** | **每日审核摘要 Cron Trigger 是否默认开启** | **默认开启（`0 1 * * *` UTC = 北京时间 09:00），配「零活动静默（Quiet-When-Zero）」+ 过期表 GC；另挂 `*/15 * * * *` 孤儿任务轻扫描** | 无评论零打扰，有活动日均最多 1 封（仅占 Resend 免费月额 1%），且确保 `ctx.waitUntil` 极端中断后 `<= 15 min` 挽救；支持 `DIGEST_CRON_ENABLED=false` 一键关闭 |

---

## 7. 红队审校结论（`arch-redteam: PASS`）与护栏摘要

- **Round 1 → Round 2 收敛轨迹**：`arch-redteam` Round 1 检出 4 项 `[BLOCKER]`（Git 同名 branch/tag 推送冲突、Astro 7 `session: false` / 分阶段 `wrangler.jsonc` / `x18n` 分隔符与全点分 Key、D1 `batch()` 审批并发重放漏洞、Turnstile/域隔离幂等顺序 + 时间片限流归零 + `/api/comments` 整包陈旧缓存）与 4 项 `[RISK-NOTE]`；Round 2 全部根治后获 **`PASS`**。
- **施工必守 `[RISK-NOTE]` 护栏**：
  1. `astro.config.mjs` 使用具名导入 `import { X18nDevtools } from "@x18n/devtools/vite"` 且以 `process.argv.includes("dev")` 门控。
  2. `GET /api/comments/moderation-action` 返回 `no-store` 确认页，`confirmSig` 须绑定完整 `tid|commentId|action|exp|nonce|confirmExp`；`scheduled()` 严格按 `controller.cron` 分流，确保 `*/15 * * * *` 永不误发日报。
  3. `POST /api/comments` 幂等命中仅返回最小回执 `{ id, status, moderationState }`；`rate_limit_windows` 归 `1` 分支须同步刷新 `window_start`/`expires_at`。
  4. `P1-S1` 落地即跑通 `astro check && vp check && x18n check && vitest run && vp run build`，并核验 `dist/server/entry.mjs` 存在且 `dist/server/wrangler.json` 不含 `SESSION` KV。
- **推荐施工分工**：`JSO-425` ~ `JSO-437` 由 `[bot:dev]` 按 Phase 1 → 2 → 3 依赖顺序逐单新会话 TDD 实施；`JSO-438`（Cloudflare D1/DO/Turnstile/Resend DNS SPF/DKIM/DMARC、生产发布验收与 GitHub Profile 回填）由 `[bot:cloud-ops]` 与 `[bot:dev]` 协同交付。
