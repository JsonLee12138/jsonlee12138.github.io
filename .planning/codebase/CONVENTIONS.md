# 代码约定

**最后更新:** 2026-03-22

---

## 代码风格

### ESLint 配置
- **基础配置:** `@antfu/eslint-config` ^7.2.0
- **插件:**
  - `eslint-plugin-astro` ^1.5.0
  - `eslint-plugin-format` ^1.3.1
  - `@unocss/eslint-plugin` ^66.6.0

### Prettier
- **插件:** `prettier-plugin-astro` ^0.14.1
- **用途:** Astro 文件格式化

---

## TypeScript 约定

### 严格模式
```json
{
  "extends": "astro/tsconfigs/strict",
  "compilerOptions": {
    "strictNullChecks": true
  }
}
```

### 类型导出模式
```typescript
// 统一在 config.ts 中导出类型和常量
export const SUPPORTED_LOCALES = ['en', 'zh'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
```

### 接口命名
- 使用 `interface` 而非 `type` 定义对象类型
- Props 接口使用 `Props` 命名
- 消息接口使用 `{Feature}Messages` 命名

```typescript
interface HomeMessages {
  heroBadge: string
  heroTitleLead: string
  // ...
}

interface Props {
  locale: string
  messages: HomeMessages
}
```

---

## React 组件约定

### 文件结构
```tsx
// 1. 导入
import { Icon } from '@iconify/react'
import { motion } from 'framer-motion'
import type { Locale } from '../i18n/config'

// 2. 类型定义
interface Props {
  locale: Locale
  // ...
}

// 3. 组件定义 (默认导出)
export default function Component({ locale }: Props) {
  // hooks 在前
  const lenis = useLenis()

  // 回调函数
  const scrollTo = useCallback((id: string) => {
    lenis?.scrollTo(`#${id}`, { duration: 1.2 })
  }, [lenis])

  // 效应
  useEffect(() => {
    // ...
  }, [])

  // JSX 返回
  return <div>...</div>
}
```

### Hook 使用顺序
1. `useState` / `useReducer` - 状态
2. `useCallback` - 回调
3. `useMemo` - 记忆化
4. `useEffect` - 副作用
5. 自定义 Hooks (`useLenis`, etc.)

### 导出规范
- **默认导出:** 用于组件
- **命名导出:** 用于工具函数、常量、类型

---

## Astro 组件约定

### Props 定义
```astro
---
// 使用 TypeScript 类型注解
interface Props {
  title: string
  description?: string
}

const { title, description = "默认值" } = Astro.props
---

<div>{title}</div>
```

### Slot 使用
```astro
---
import BaseLayout from '../layouts/BaseLayout.astro'
---

<BaseLayout title="页面">
  <slot />  <!-- 默认插槽 -->
  <slot name="sidebar" />  <!-- 具名插槽 -->
</BaseLayout>
```

### 客户端指令
```astro
<!-- 交互式组件 -->
<InteractiveComponent client:load />      <!-- 立即加载 -->
<InteractiveComponent client:visible />   <!-- 可见时加载 -->
<InteractiveComponent client:idle />      <!-- 空闲时加载 -->
<InteractiveComponent client:only="react" />  <!-- 仅客户端 -->
```

---

## 样式约定

### UnoCSS 原子类
```html
<!-- 优先使用原子类 -->
<div class="flex gap-4 items-center p-4 bg-white rounded-lg shadow-sm">

<!-- 复杂样式使用 shortcuts (uno.config.ts) -->
<div class="noise-bg">  <!-- 预定义快捷方式 -->
```

### 条件样式
```tsx
// 使用 clsx 处理条件类名
import { clsx } from 'clsx'

className={clsx(
  'text-xs font-mono px-3 py-1.5',
  isActive ? 'text-ink font-bold' : 'text-graphite',
  'transition-colors hover:bg-gray-50'
)}
```

### 响应式设计
```html
<!-- 移动优先 -->
<div class="flex-col md:flex-row lg:flex gap-4">
```

### 动画类
```tsx
// Framer Motion 动画
<motion.div
  initial={{ opacity: 0, y: 20 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: 0.8, ease: 'easeOut' }}
>
```

---

## 命名约定

### 文件和目录
| 类型 | 命名方式 | 示例 |
|------|----------|------|
| 组件 | PascalCase | `Navbar.tsx`, `Hero.tsx` |
| 布局 | PascalCase | `BaseLayout.astro` |
| 内容文件 | kebab-case | `my-first-post.md` |
| 工具模块 | camelCase | `content.config.ts` |
| 翻译文件 | 语言代码 | `en.ts`, `zh.ts` |

### 代码标识符
| 类型 | 命名方式 | 示例 |
|------|----------|------|
| 组件 | PascalCase | `Navbar`, `HeroSection` |
| 变量/函数 | camelCase | `scrollTo`, `activeSection` |
| 常量 | UPPER_SNAKE_CASE | `SITE_TITLE`, `SUPPORTED_LOCALES` |
| 类型/接口 | PascalCase | `Props`, `Messages`, `Locale` |
| CSS 类 | kebab-case | `post-card`, `nav-link` |

---

## 错误处理

### TypeScript 错误
- 使用 `// @ts-check` 启用检查
- 使用 `// @ts-ignore` 抑制特定错误 (谨慎使用)

### Astro 错误
- 使用 `try/catch` 处理异步错误
- 使用 ` Astro.error()` 抛出构建错误

---

## 注释约定

### JSDoc 风格
```typescript
/**
 * 从路径中交换语言代码
 * @param pathname - 当前路径
 * @param locale - 目标语言
 * @returns 新路径
 */
export function swapLocaleInPath(pathname: string, locale: Locale): string
```

### 行内注释
```tsx
// 使用 Lenis 进行平滑滚动
const lenis = useLenis()

// 计算当前激活的 section
for (const section of sectionCacheRef.current) {
  // ...
}
```

---

## Git 提交约定

基于项目使用的 ESLint 配置，遵循 Conventional Commits:

```
feat: 新增多语言支持
fix: 修复导航滚动问题
docs: 更新 README
style: 代码格式化
refactor: 重构 i18n 模块
test: 添加测试用例
chore: 更新依赖
```

---

*最后更新：2026-03-22 - 代码库映射初始化*
