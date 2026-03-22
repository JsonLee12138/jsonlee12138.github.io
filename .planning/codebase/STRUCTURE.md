# 项目结构

**最后更新:** 2026-03-22

---

## 根目录结构

```
/Users/jsonlee/Projects/Web/blog/
├── .astro/                 # Astro 构建缓存和类型定义
├── .claude/                # Claude Code 配置和 GSD 工作流
├── .ccb/                   # 会话历史记录
├── .git/                   # Git 版本控制
├── .vscode/                # VSCode 配置
├── dist/                   # 生产构建输出
├── node_modules/           # npm 依赖
├── public/                 # 静态资源 (直接复制到 dist)
├── src/                    # 源代码
├── .planning/              # GSD 规划文档 (新增)
├── astro.config.mjs        # Astro 配置
├── package.json            # 依赖定义
├── tsconfig.json           # TypeScript 配置
├── uno.config.ts           # UnoCSS 配置
└── README.md               # 项目说明
```

---

## src/ 目录详解

```
src/
├── assets/                 # 静态资源 (图片、字体等)
│   └── [资源文件]
├── components/             # UI 组件
│   ├── *.astro            # Astro 组件
│   └── *.tsx              # React 组件
├── content/                # 内容集合
│   └── blog/              # 博客文章目录
│       ├── [slug]/        # 文章目录
│       │   └── cover.jpg  # 文章封面图
│       └── [slug].md(x)   # 文章 Markdown 文件
├── i18n/                   # 国际化模块
│   ├── config.ts          # 语言配置
│   ├── index.ts           # 消息导出
│   ├── messages/          # 翻译文件
│   │   ├── en.ts          # 英文翻译
│   │   └── zh.ts          # 中文翻译
│   └── routing.ts         # 路由处理
├── layouts/                # 布局组件
│   ├── BaseLayout.astro   # 基础布局
│   └── BlogPost.astro     # 博客文章布局
├── pages/                  # 页面路由
│   ├── [locale]/          # 国际化路由
│   │   ├── about.astro    # 关于页面
│   │   ├── blog/          # 博客路由
│   │   │   ├── [...slug].astro  # 文章详情
│   │   │   └── index.astro      # 博客列表
│   │   ├── index.astro    # 首页
│   │   └── projects.astro # 项目页面
│   ├── about.astro        # 旧版关于页面 (重定向)
│   ├── blog/              # 旧版博客路由 (重定向)
│   └── index.astro        # 旧版首页 (重定向)
├── styles/                 # 全局样式
│   └── global.css         # 全局 CSS
├── consts.ts              # 全局常量
└── content.config.ts      # 内容集合定义
```

---

## 关键位置说明

### 页面路由映射

| 路由 | 文件 | 说明 |
|------|------|------|
| `/` | `src/pages/index.astro` | 重定向到 `/en/` 或 `/zh/` |
| `/[locale]/` | `src/pages/[locale]/index.astro` | 首页 (按语言) |
| `/[locale]/blog` | `src/pages/[locale]/blog/index.astro` | 博客列表 |
| `/[locale]/blog/[slug]` | `src/pages/[locale]/blog/[...slug].astro` | 文章详情 |
| `/[locale]/about` | `src/pages/[locale]/about.astro` | 关于页面 |
| `/[locale]/projects` | `src/pages/[locale]/projects.astro` | 项目页面 |

### 组件存放位置

| 组件类型 | 位置 | 说明 |
|----------|------|------|
| 静态组件 | `src/components/*.astro` | 头部、页脚等 |
| 交互组件 | `src/components/*.tsx` | 导航、动画等 |
| 布局组件 | `src/layouts/` | 页面框架 |

### 内容管理

| 内容类型 | 位置 | Schema |
|----------|------|--------|
| 博客文章 | `src/content/blog/` | `content.config.ts` |

---

## 命名约定

### 文件命名
- **组件:** PascalCase (如 `Navbar.tsx`, `Hero.tsx`)
- **布局:** PascalCase + `.astro` (如 `BaseLayout.astro`)
- **工具模块:** camelCase + `.ts` (如 `content.config.ts`)
- **翻译文件:** 语言代码 + `.ts` (如 `en.ts`, `zh.ts`)

### 目录命名
- **源代码目录:** 小写 + 复数 (如 `components/`, `layouts/`)
- **内容目录:** 小写 + 复数 (如 `blog/`)

---

## 构建产物

### dist/ 目录结构
```
dist/
├── _astro/              # Astro 构建资源
│   ├── [hash].js        # 打包后的 JS
│   └── [hash].css       # 打包后的 CSS
├── [locale]/            # 国际化页面
│   ├── index.html       # 首页
│   └── blog/            # 博客页面
├── public/              # 公共资产
└── sitemap.xml          # 站点地图
```

---

## 配置汇总

| 配置文件 | 路径 | 用途 |
|----------|------|------|
| Astro | `astro.config.mjs` | 集成、站点配置 |
| TypeScript | `tsconfig.json` | 类型检查 |
| UnoCSS | `uno.config.ts` | 原子化 CSS |
| ESLint | `.eslintrc` / `package.json` | 代码质量 |
| VSCode | `.vscode/settings.json` | 编辑器设置 |

---

*最后更新：2026-03-22 - 代码库映射初始化*
