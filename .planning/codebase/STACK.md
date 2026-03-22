# 技术栈

**项目类型:** Astro 博客/个人网站

**最后更新:** 2026-03-22

---

## 核心框架

### Astro 5.17.1
- **用途:** 静态站点生成器，提供 Island 架构
- **入口配置:** `astro.config.mjs`
- **关键特性:**
  - 文件路由系统 (`src/pages/`)
  - 内容集合 (`src/content/`)
  - MDX 支持

### TypeScript
- **配置:** `tsconfig.json`
- **严格模式:** 启用 `strictNullChecks`
- **类型定义:** `.astro/types.d.ts`

---

## UI 框架

### React 18
- **集成:** `@astrojs/react`
- **用途:** 交互式组件
- **位置:** `src/components/*.tsx`

### Framer Motion 11
- **用途:** 动画效果
- **使用位置:** `Navbar.tsx`, `Hero.tsx`

### Three.js + React Three Fiber
- **依赖:** `three@^0.160.0`, `@react-three/fiber@^8.0.0`, `@react-three/drei@^9.0.0`
- **用途:** 3D 场景渲染
- **位置:** `Scene.tsx`

---

## 样式方案

### UnoCSS 66.6
- **预设:** `presetWind4` (Tailwind v4 兼容)
- **配置:** `uno.config.ts`
- **重置样式:** `@unocss/reset`

### 设计令牌 (来自 `uno.config.ts`)
```ts
colors: {
  background: '#F7F5F2',  // 米色背景
  surface: '#FFFFFF',     // 白色表面
  ink: '#1C1C1C',         // 深色文本
  graphite: '#666666',    // 灰色文本
  accent: '#0047FF',      // 蓝色强调
  border: '#E5E0D8',      // 边框颜色
}
```

### 字体配置 (Fontsource)
- **Sans:** Inter (400/500/600/700)
- **Serif:** Instrument Serif (400)
- **Mono:** Maple Mono (400)

---

## 内容管理

### Astro Content Collections
- **配置:** `src/content.config.ts`
- **集合:** `blog`
- **Schema 字段:**
  - `title` (必填)
  - `description` (必填)
  - `pubDate` (必填)
  - `updatedDate` (可选)
  - `heroImage` (可选)
  - `category` (可选)

### MDX 支持
- **集成:** `@astrojs/mdx`
- **用途:** 在 Markdown 中使用 React 组件

---

## 依赖详情

### 生产依赖
| 包名 | 版本 | 用途 |
|------|------|------|
| astro | ^5.17.1 | 核心框架 |
| react | ^18.0.0 | UI 库 |
| react-dom | ^18.0.0 | React DOM |
| framer-motion | ^11.0.0 | 动画 |
| three | ^0.160.0 | 3D 渲染 |
| @react-three/fiber | ^8.0.0 | React Three.js 渲染器 |
| @react-three/drei | ^9.0.0 | Three.js 工具集 |
| lenis | ^1.3.17 | 平滑滚动 |
| lucide-react | ^0.400.0 | 图标库 |
| clsx | ^2.0.0 | 类名工具 |
| sharp | ^0.34.3 | 图片处理 |

### 开发依赖
| 包名 | 版本 | 用途 |
|------|------|------|
| @antfu/eslint-config | ^7.2.0 | ESLint 配置 |
| @unocss/eslint-plugin | ^66.6.0 | UnoCSS ESLint |
| eslint | ^9.39.2 | 代码检查 |
| eslint-plugin-astro | ^1.5.0 | Astro ESLint |
| eslint-plugin-format | ^1.3.1 | 格式化插件 |
| prettier-plugin-astro | ^0.14.1 | Astro Prettier |
| @types/react | ^18.0.0 | React 类型 |
| @types/three | ^0.160.0 | Three.js 类型 |

---

## 构建工具

### Vite (通过 Astro 内置)
- **热更新:** 开发服务器自动刷新
- **优化:** 生产构建自动代码分割

### RSS 生成
- **集成:** `@astrojs/rss`
- **源文件:** `src/pages/rss.xml.js`

### 站点地图
- **集成:** `@astrojs/sitemap`
- **自动生成:** 基于页面路由

---

## 图标方案

### Lucide React
- **版本:** ^0.400.0
- **用途:** UI 图标
- **使用位置:** 导航、按钮等

### Iconify (可选)
- **集成:** `@iconify/react`
- **用途:** 更多图标选择

---

## 关键文件位置

| 文件 | 用途 |
|------|------|
| `astro.config.mjs` | Astro 配置 |
| `uno.config.ts` | UnoCSS 配置 |
| `tsconfig.json` | TypeScript 配置 |
| `src/content.config.ts` | 内容集合定义 |
| `src/consts.ts` | 全局常量 (SITE_TITLE, SITE_DESCRIPTION) |
| `src/i18n/config.ts` | 国际化配置 |

---

## 开发服务器

```bash
npm run dev      # localhost:4321
npm run build    # 生产构建到 ./dist
npm run preview  # 本地预览生产构建
```

---

*最后更新：2026-03-22 - 代码库映射初始化*
