# 测试文档

**最后更新:** 2026-03-22

---

## 当前测试状态

**测试框架:** 未配置

**测试覆盖:** 无

---

## 现状分析

根据代码库扫描，本项目当前**没有配置任何测试框架**。

### 检测范围
- ❌ 未找到 Vitest 配置
- ❌ 未找到 Jest 配置
- ❌ 未找到 `*.test.*` 文件
- ❌ 未找到 `*.spec.*` 文件
- ❌ 未找到 `__tests__` 目录

---

## 推荐测试方案

### 单元测试 (推荐)

#### Vitest (首选)
与 Vite/Astro 生态最兼容的测试框架。

**安装:**
```bash
npm install -D vitest @vitest/ui jsdom
```

**配置 (`vitest.config.ts`):**
```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      reporter: ['text', 'json', 'html'],
    },
  },
})
```

**示例测试:**
```typescript
// src/i18n/index.test.ts
import { describe, it, expect } from 'vitest'
import { getMessages, isLocale } from './index'

describe('i18n', () => {
  describe('isLocale', () => {
    it('should return true for valid locales', () => {
      expect(isLocale('en')).toBe(true)
      expect(isLocale('zh')).toBe(true)
    })

    it('should return false for invalid locales', () => {
      expect(isLocale('fr')).toBe(false)
      expect(isLocale('')).toBe(false)
    })
  })

  describe('getMessages', () => {
    it('should return messages for valid locale', () => {
      const messages = getMessages('en')
      expect(messages).toBeDefined()
      expect(messages.nav).toBeDefined()
    })
  })
})
```

### 组件测试

#### Testing Library + Vitest
用于测试 React 组件。

**安装:**
```bash
npm install -D @testing-library/react @testing-library/jest-dom
```

**示例测试:**
```typescript
// src/components/Navbar.test.tsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import Navbar from './Navbar'

describe('Navbar', () => {
  it('should render navigation labels', () => {
    render(
      <Navbar
        locale="en"
        labels={{
          intro: 'Intro',
          projects: 'Projects',
          essays: 'Essays',
          contact: 'Contact',
          language: 'Language',
        }}
      />
    )

    expect(screen.getByText('Projects')).toBeInTheDocument()
  })
})
```

### E2E 测试 (可选)

#### Playwright
用于端到端测试。

**安装:**
```bash
npm install -D @playwright/test
npx playwright install
```

**配置 (`playwright.config.ts`):**
```typescript
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  webServer: {
    command: 'npm run dev',
    port: 4321,
  },
  use: {
    baseURL: 'http://localhost:4321',
  },
})
```

**示例测试 (`e2e/home.spec.ts`):**
```typescript
import { test, expect } from '@playwright/test'

test('home page loads', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Astro Blog/)
})

test('navigation works', async ({ page }) => {
  await page.goto('/en/')
  await page.click('a:has-text("Projects")')
  await expect(page).toHaveURL(/\/en\/projects/)
})
```

---

## 测试脚本

### package.json 建议配置
```json
{
  "scripts": {
    "test": "vitest",
    "test:ui": "vitest --ui",
    "test:coverage": "vitest --coverage",
    "test:e2e": "playwright test"
  }
}
```

---

## 测试优先级

基于当前项目规模，建议按以下优先级添加测试:

1. **高优先级 - 工具函数**
   - `src/i18n/index.ts` - 国际化函数
   - `src/i18n/routing.ts` - 路由处理

2. **中优先级 - 核心组件**
   - `src/components/Navbar.tsx` - 导航组件
   - `src/components/Hero.tsx` - 首页英雄区

3. **低优先级 - 布局组件**
   - `src/layouts/BaseLayout.astro` - 基础布局
   - `src/components/BaseHead.astro` - Head 组件

---

## CI/CD 集成

### GitHub Actions 示例
```yaml
# .github/workflows/test.yml
name: Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm run test:run
```

---

*最后更新：2026-03-22 - 代码库映射初始化*
