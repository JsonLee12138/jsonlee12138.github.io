# 技术债务和关注点

**最后更新:** 2026-03-22

---

## 已知问题

### 1. 缺少测试覆盖
**严重程度:** 中

**问题:** 代码库没有任何单元测试或 E2E 测试。

**影响:**
- 重构时缺乏安全保障
- 难以发现回归问题
- 降低代码可信度

**建议:**
- 优先为 `src/i18n/` 模块添加单元测试
- 为核心 React 组件添加组件测试
- 考虑添加 E2E 测试覆盖关键用户流程

---

### 2. 旧版路由残留
**严重程度:** 低

**问题:** 存在旧版非国际化路由文件:
- `src/pages/about.astro`
- `src/pages/blog/index.astro`
- `src/pages/index.astro`

**影响:**
- 可能导致 SEO 重复内容问题
- 增加维护负担

**建议:**
- 确认这些文件是否用于重定向
- 如果不是，考虑删除或添加明确的重定向逻辑

---

### 3. 缺少环境变量配置
**严重程度:** 低

**问题:** 站点 URL 硬编码在 `astro.config.mjs` 中:
```typescript
site: 'https://jsonlee12138.github.io'
```

**影响:**
- 不同环境 (开发/预发布/生产) 无法灵活配置
- 可能在开发时意外使用生产 URL

**建议:**
```typescript
site: process.env.SITE_URL || 'https://jsonlee12138.github.io'
```

---

### 4. 图片资源未优化
**严重程度:** 低

**问题:** 头像图片直接使用 `/images/avatar.png`，未看到 Astro 图片优化集成。

**影响:**
- 图片加载性能可能不佳
- 无响应式图片支持

**建议:**
```typescript
import { Image } from 'astro:assets'
import avatar from '../assets/avatar.png'

<Image src={avatar} alt="Json Lee" widths={[400, 800]} formats={['webp', 'avif']} />
```

---

## 潜在改进点

### 性能优化

#### 1. 懒加载非关键组件
**当前:** `Scene.tsx` (3D 场景) 在 Hero 中立即加载

**建议:** 使用 `client:visible` 或 `client:idle`
```astro
<Scene client:visible />
```

#### 2. 字体预加载
**当前:** 使用 Fontsource，无预加载

**建议:** 添加关键字体预加载
```html
<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
```

#### 3. Lenis 滚动优化
**当前:** 全局启用 Lenis

**建议:** 仅在需要的页面启用，减少不必要的 JavaScript 执行

---

### 可访问性 (A11y)

#### 1. 语言切换
**当前:** 语言按钮使用 `<button>`，但下拉菜单可能缺少 ARIA 属性

**建议:**
```tsx
<button
  aria-expanded={showLangMenu}
  aria-haspopup="true"
  onClick={() => setShowLangMenu(!showLangMenu)}
>
```

#### 2. 滚动到锚点
**当前:** 使用平滑滚动，但可能跳过焦点管理

**建议:** 滚动后设置焦点
```typescript
const scrollTo = useCallback((id: string) => {
  const element = document.getElementById(id)
  element?.focus?.()
  lenis?.scrollTo(`#${id}`, { duration: 1.2 })
}, [lenis])
```

---

### SEO 改进

#### 1. 结构化数据
**建议:** 添加 JSON-LD 结构化数据
```json
{
  "@context": "https://schema.org",
  "@type": "Blog",
  "name": "Astro Blog",
  "url": "https://jsonlee12138.github.io"
}
```

#### 2. 博客文章元数据
**当前:** Schema 包含 `category` 字段

**建议:** 实际使用 `category` 生成标签页面或过滤功能

---

### 开发体验

#### 1. 组件文档
**建议:** 为组件添加 JSDoc 文档
```typescript
/**
 * 导航组件 - 提供页面间导航和平滑滚动
 * @param locale - 当前语言
 * @param labels - 导航标签文本
 */
export default function Navbar({ locale, labels }: Props)
```

#### 2. TypeScript 路径别名
**建议:** 配置路径别名简化导入
```json
{
  "compilerOptions": {
    "paths": {
      "@components/*": ["./src/components/*"],
      "@i18n/*": ["./src/i18n/*"],
      "@layouts/*": ["./src/layouts/*"]
    }
  }
}
```

---

## 技术栈考虑

### 依赖版本检查
**当前主要依赖版本:**
| 包 | 版本 | 最新 | 状态 |
|------|------|------|------|
| Astro | ^5.17.1 | - | ✅ 最新 |
| React | ^18.0.0 | 19 | ⚠️ 可升级 |
| Three.js | ^0.160.0 | - | ✅ 合理 |
| Framer Motion | ^11.0.0 | - | ✅ 最新 |

### 潜在依赖精简
- `clsx` - 可考虑用模板字符串替代
- `lucide-react` + `@iconify/react` - 可统一到单一图标方案

---

## 安全风险

### 当前评估: 低风险

**原因:**
- 纯静态站点
- 无用户输入处理
- 无后端 API
- 无敏感数据存储

### 建议关注
1. **npm 依赖安全:** 定期运行 `npm audit`
2. **第三方脚本:** 如果使用分析服务，审查隐私政策
3. **Content Security Policy:** 考虑添加 CSP headers

---

## 债务优先级

### 高优先级 (影响核心功能)
- [ ] 添加 i18n 模块测试

### 中优先级 (影响开发效率)
- [ ] 清理旧版路由
- [ ] 配置环境变量

### 低优先级 (优化改进)
- [ ] 图片优化
- [ ] 懒加载 3D 场景
- [ ] 添加结构化数据
- [ ] 改进 A11y

---

*最后更新：2026-03-22 - 代码库映射初始化*
