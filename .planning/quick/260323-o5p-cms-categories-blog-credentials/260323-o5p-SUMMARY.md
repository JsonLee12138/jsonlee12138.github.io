# Quick Task 260323-o5p: 修复 CMS 认证错误

**Date:** 2026-03-23
**Commits:** fcafada, df81820

## Problem

Blog 页面出现认证错误：
- `POST /api/categories 403` - Categories 集合缺少公开访问权限
- `fetch failed` in getStaticPaths - 不必要的 credentials 导致认证检查
- `internalConnectMultiple` - IPv6/IPv4 双栈连接超时

## Changes Made

### 1. apps/cms/src/collections/Categories.ts
添加了 `access.read` 配置允许公开访问：
```typescript
access: {
  // Allow public read access to categories (used in blog frontend)
  read: () => true,
},
```

### 2. apps/blog/src/pages/[locale]/blog/[...slug].astro
1. 移除了 `getStaticPaths` 中不必要的 `credentials: 'include'`
2. 添加 5 秒超时处理
3. 更新默认端口从 3001 到 3200
4. 添加更好的错误日志

```typescript
// Before
const response = await fetch(url, { credentials: 'include' });

// After
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), 5000);
const response = await fetch(url, { signal: controller.signal });
clearTimeout(timeoutId);
```

## Result

- Categories API 现在允许公开读取
- Blog 页面不再发送不必要的认证 cookie
- getStaticPaths 有超时保护，不会卡住
- 错误日志更清晰，方便调试
