# 架构文档

**最后更新:** 2026-03-22

---

## 架构概览

本项目采用 **Astro Island 架构**，结合静态生成与 React 交互式组件。

```
┌─────────────────────────────────────────────────────────┐
│                    浏览器                               │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐     │
│  │   Astro     │  │   React     │  │   Three.js  │     │
│  │   静态页面   │  │   Islands   │  │   场景      │     │
│  └─────────────┘  └─────────────┘  └─────────────┘     │
└─────────────────────────────────────────────────────────┘
                          ▲
                          │ 构建时生成
┌─────────────────────────────────────────────────────────┐
│                    Astro 构建系统                        │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐     │
│  │   Markdown  │  │   MDX       │  │   React     │     │
│  │   内容      │  │   组件      │  │   组件      │     │
│  └─────────────┘  └─────────────┘  └─────────────┘     │
└─────────────────────────────────────────────────────────┘
```

---

## 目录层级

```
src/
├── components/        # UI 组件 (Astro + React)
│   ├── *.astro       # 静态/部分交互组件
│   └── *.tsx         # 纯 React 交互组件
├── content/          # 内容集合
│   └── blog/         # 博客文章 (Markdown/MDX)
├── i18n/             # 国际化模块
│   ├── config.ts     # 语言配置
│   ├── index.ts      # 消息导出
│   ├── messages/     # 翻译文件
│   └── routing.ts    # 路由处理
├── layouts/          # 布局组件
│   ├── BaseLayout.astro   # 基础布局
│   └── BlogPost.astro     # 博客文章布局
├── pages/            # 页面路由
│   ├── [locale]/     # 国际化路由
│   └── *.astro       # 静态页面
└── content.config.ts # 内容集合定义
```

---

## 数据流

### 1. 内容获取流程
```
src/content/blog/*.md(x)
         ↓
  Astro Content Collections API
         ↓
  getCollection('blog')
         ↓
  类型验证 (zod schema)
         ↓
  页面组件渲染
```

### 2. 国际化流程
```
用户访问 /zh/blog/...
         ↓
  [locale] 动态路由捕获
         ↓
  检测 locale ('zh' | 'en')
         ↓
  getMessages(locale)
         ↓
  渲染对应语言内容
         ↓
  语言切换 → swapLocaleInPath() → 重定向
```

### 3. 导航滚动流程
```
Navbar 组件挂载
         ↓
  useLenis 监听滚动
         ↓
  计算当前 section 位置
         ↓
  更新 activeSection 状态
         ↓
  高亮对应导航点
```

---

## 组件分层

### 布局层 (Layouts)
| 组件 | 职责 |
|------|------|
| `BaseLayout.astro` | 页面框架，包含 Head、导航、页脚 |
| `BlogPost.astro` | 博客文章专用布局 |

###  UI 层 (Components)
| 组件 | 类型 | 职责 |
|------|------|------|
| `Header.astro` | Astro | 页面头部 |
| `Footer.astro` | Astro | 页面底部 |
| `BaseHead.astro` | Astro | 通用 Head 元素 |
| `Navbar.tsx` | React | 侧边导航，带平滑滚动 |
| `Hero.tsx` | React | 首页英雄区域 |
| `ProjectGrid.tsx` | React | 项目展示网格 |
| `WritingList.tsx` | React | 文章列表 |
| `PostCard.tsx` | React | 文章卡片 |
| `ReadingProgress.tsx` | React | 阅读进度指示器 |
| `ScrollIndicator.tsx` | React | 滚动位置指示 |
| `AnimatedSection.tsx` | React | 动画区块 |
| `Scene.tsx` | React | Three.js 3D 场景 |

### 功能层 (Features)
| 组件 | 职责 |
|------|------|
| `LenisProvider.tsx` | 平滑滚动上下文 |
| `FormattedDate.astro` | 日期格式化显示 |

---

## 入口点

### 主入口
- **首页:** `src/pages/index.astro` → 重定向到 `/[locale]/index.astro`
- **国际化首页:** `src/pages/[locale]/index.astro`
- **博客列表:** `src/pages/[locale]/blog/index.astro`
- **文章详情:** `src/pages/[locale]/blog/[...slug].astro`
- **关于页面:** `src/pages/[locale]/about.astro`

### RSS 源
- **文件:** `src/pages/rss.xml.js`

---

## 关键抽象

### 1. 国际化系统
```typescript
// src/i18n/config.ts
export const SUPPORTED_LOCALES = ['en', 'zh']
export type Locale = 'en' | 'zh'
export const DEFAULT_LOCALE: Locale = 'en'

// src/i18n/index.ts
export function getMessages(locale: Locale): Messages
export function detectLocaleFromNavigator(): Locale
```

### 2. 内容集合 Schema
```typescript
// src/content.config.ts
const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    heroImage: image().optional(),
    category: z.string().optional(),
  }),
})
```

### 3. 平滑滚动集成
```typescript
// useLenis hook
useLenis(({ scroll }) => {
  // 每帧调用，同步滚动位置
  // 用于导航高亮计算
})

// 手动滚动
const scrollTo = useCallback((id: string) => {
  lenis?.scrollTo(`#${id}`, { duration: 1.2 })
}, [lenis])
```

---

## 性能优化

### 1. Island 架构
- 静态内容 (Astro) 零 JavaScript 输出
- 交互组件 (React) 按需水合

### 2. 资源优化
- **图片:** Sharp 自动优化
- **字体:** Fontsource 本地托管
- **CSS:** UnoCSS 原子化，按需生成

### 3. 滚动优化
- **Lenis:** 惯性滚动，每帧同步
- **useLenis:** 替代 RAF，避免重复监听

---

## 部署目标

**站点:** https://jsonlee12138.github.io

**构建输出:** `./dist/` 目录

---

*最后更新：2026-03-22 - 代码库映射初始化*
