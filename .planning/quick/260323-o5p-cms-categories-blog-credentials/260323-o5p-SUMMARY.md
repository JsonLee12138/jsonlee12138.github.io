# Quick Task 260323-o5p: 修复 CMS 认证错误

**Date:** 2026-03-23
**Commit:** fcafada

## Problem

Blog 页面出现认证错误：
- `POST /api/categories 403` - Categories 集合缺少公开访问权限
- `fetch failed` in getStaticPaths - 不必要的 credentials 导致认证检查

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
移除了 `getStaticPaths` 中不必要的 `credentials: 'include'`：
```typescript
// Before
const response = await fetch(url, { credentials: 'include' });

// After
const response = await fetch(url);
```

## Result

- Categories API 现在允许公开读取
- Blog 页面不再发送不必要的认证 cookie
- 公开内容不需要认证
