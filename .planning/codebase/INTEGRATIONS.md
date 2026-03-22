# 外部集成

**最后更新:** 2026-03-22

---

## 外部 API 和服务

### GitHub
- **用途:** 链接到个人 GitHub 主页
- **使用位置:** `src/components/Hero.tsx`
- **URL:** `https://github.com/JsonLee12138`
- **集成方式:** 外部链接 (无 API 调用)

### Fontsource
- **用途:** Web 字体托管服务
- **配置:** `uno.config.ts`
- **字体:**
  - Inter (sans-serif)
  - Instrument Serif (serif)
  - Maple Mono (mono)
- **集成方式:** UnoCSS preset-web-fonts

### Iconify
- **用途:** 图标库
- **包:** `@iconify/react`
- **使用位置:** `src/components/Hero.tsx`
- **图标示例:** `line-md:github-loop`

### Lucide Icons
- **用途:** 图标库
- **包:** `lucide-react`
- **使用位置:** `src/components/Hero.tsx`, `src/components/Navbar.tsx` (通过导入)
- **图标示例:** `ArrowRight`

---

## 数据集成

### 内容来源
| 类型 | 来源 | 集成方式 |
|------|------|----------|
| 博客文章 | `src/content/blog/*.md(x)` | Astro Content Collections |
| 项目数据 | 未配置 (待实现) | — |

### RSS 源
- **文件:** `src/pages/rss.xml.js`
- **包:** `@astrojs/rss`
- **输出:** `/rss.xml`

---

## 认证/授权

**当前状态:** 无认证系统

博客为纯静态站点，无需用户认证。

---

## 数据库

**当前状态:** 无数据库

所有内容存储在文件系统中:
- 博客文章：Markdown/MDX 文件
- 配置数据：TypeScript 模块

---

## 第三方服务 (未使用但推荐)

### 分析服务 (可选)
- Google Analytics
- Plausible Analytics
- Fathom Analytics

### 评论系统 (可选)
- Giscus (GitHub Discussions 驱动)
- Utterances (GitHub Issues 驱动)
- Disqus

### 部署平台 (推荐)
- GitHub Pages (当前目标)
- Vercel
- Netlify
- Cloudflare Pages

---

## Webhook 和集成点

### 构建触发
- **GitHub Actions:** 推送时自动构建
- **手动触发:** `npm run build`

### 潜在集成点
1. **GitHub API:** 自动获取项目仓库信息
2. **Markdown 处理:** 自定义 Remark/Rehype 插件
3. **图片优化:** Sharp 自动处理

---

## API 端点

**当前状态:** 无后端 API

项目为纯静态站点，不提供 API 端点。

---

## 环境变量

**当前状态:** 无环境变量配置

所有配置硬编码在源码中。

---

## 安全考虑

### 当前实现
- ✅ 无敏感信息暴露
- ✅ 无 API 密钥硬编码
- ✅ 无用户数据收集

### 建议
- 如果添加分析服务，将密钥存储在环境变量
- 考虑添加 Content Security Policy (CSP)

---

*最后更新：2026-03-22 - 代码库映射初始化*
