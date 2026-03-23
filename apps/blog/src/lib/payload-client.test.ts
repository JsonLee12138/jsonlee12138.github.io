import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock fetch globally
const mockFetch = vi.fn()
global.fetch = mockFetch as typeof fetch

import { getPublishedPosts, getPostBySlug, getDraftPosts, getPostBySlugForLocale } from './payload-client'

describe('payload-client', () => {
  beforeEach(() => {
    mockFetch.mockReset()
  })

  describe('getPublishedPosts', () => {
    it('should return array of published posts', async () => {
      const mockPosts = {
        docs: [
          {
            id: 1,
            titleEn: 'Test Post',
            titleZh: '测试文章',
            slugEn: 'test-post',
            slugZh: 'ce-shi-wen-zhang',
            category: { id: 1, titleEn: 'Tech', titleZh: '技术' },
            contentEn: { root: { type: 'root', children: [] } },
            status: 'published',
            heroImage: null,
            publishedAt: '2024-01-01T00:00:00Z',
            excerptEn: 'Test excerpt',
            updatedAt: '2024-01-01T00:00:00Z',
            createdAt: '2024-01-01T00:00:00Z',
          },
        ],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPosts,
      })

      const posts = await getPublishedPosts()

      expect(posts).toHaveLength(1)
      expect(posts[0].titleEn).toBe('Test Post')
      expect(posts[0].titleZh).toBe('测试文章')
      expect(posts[0].categoryNameEn).toBe('Tech')
      expect(posts[0].categoryNameZh).toBe('技术')
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/posts')
      )
    })

    it('should handle custom limit and page options', async () => {
      const mockPosts = {
        docs: [],
        totalDocs: 0,
        page: 2,
        totalPages: 5,
        hasNextPage: true,
        hasPrevPage: true,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPosts,
      })

      await getPublishedPosts({ limit: 10, page: 2 })

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('limit=10')
      )
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('page=2')
      )
    })

    it('should return empty array on API error', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'))

      const posts = await getPublishedPosts()

      expect(posts).toEqual([])
    })

    it('should return empty array on HTTP 404', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      })

      const posts = await getPublishedPosts()

      expect(posts).toEqual([])
    })
  })

  describe('getPostBySlug', () => {
    it('should return post for valid slug', async () => {
      const mockPost = {
        docs: [
          {
            id: 1,
            titleEn: 'Test Post',
            titleZh: '测试文章',
            slugEn: 'test-post',
            slugZh: 'ce-shi-wen-zhang',
            category: { id: 1, titleEn: 'Tech', titleZh: '技术' },
            contentEn: { root: { type: 'root', children: [] } },
            status: 'published',
            heroImage: null,
            publishedAt: '2024-01-01T00:00:00Z',
            excerptEn: 'Test excerpt',
            updatedAt: '2024-01-01T00:00:00Z',
            createdAt: '2024-01-01T00:00:00Z',
          },
        ],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPost,
      })

      const post = await getPostBySlug('test-post')

      expect(post).not.toBeNull()
      expect(post?.titleEn).toBe('Test Post')
      expect(post?.categoryNameEn).toBe('Tech')
    })

    it('should return null when post not found', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ docs: [] }),
      })

      const post = await getPostBySlug('non-existent')

      expect(post).toBeNull()
    })

    it('should return null on API error', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'))

      const post = await getPostBySlug('test')

      expect(post).toBeNull()
    })
  })

  describe('getDraftPosts', () => {
    it('should return array of draft posts', async () => {
      const mockPosts = {
        docs: [
          {
            id: 2,
            titleEn: 'Draft Post',
            titleZh: '草稿文章',
            slugEn: 'draft-post',
            slugZh: 'cao-gao-wen-zhang',
            category: { id: 1, titleEn: 'Tech', titleZh: '技术' },
            contentEn: { root: { type: 'root', children: [] } },
            status: 'draft',
            heroImage: null,
            publishedAt: null,
            excerptEn: 'Draft excerpt',
            updatedAt: '2024-01-02T00:00:00Z',
            createdAt: '2024-01-02T00:00:00Z',
          },
        ],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPosts,
      })

      const posts = await getDraftPosts()

      expect(posts).toHaveLength(1)
      expect(posts[0].status).toBe('draft')
      expect(posts[0].titleEn).toBe('Draft Post')
      expect(posts[0].categoryNameEn).toBe('Tech')
    })

    it('should handle custom limit option', async () => {
      const mockPosts = {
        docs: [],
        totalDocs: 0,
        page: 1,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPosts,
      })

      await getDraftPosts({ limit: 5 })

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('limit=5')
      )
    })

    it('should return empty array on API error', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'))

      const posts = await getDraftPosts()

      expect(posts).toEqual([])
    })
  })

  describe('getPostBySlugForLocale', () => {
    it('should return post for valid slug in English', async () => {
      const mockPost = {
        docs: [
          {
            id: 1,
            titleEn: 'Test Post',
            titleZh: '测试文章',
            slugEn: 'test-post',
            slugZh: 'ce-shi-wen-zhang',
            category: { id: 1, titleEn: 'Tech', titleZh: '技术' },
            contentEn: { root: { type: 'root', children: [] } },
            status: 'published',
            heroImage: null,
            publishedAt: '2024-01-01T00:00:00Z',
            excerptEn: 'Test excerpt',
            updatedAt: '2024-01-01T00:00:00Z',
            createdAt: '2024-01-01T00:00:00Z',
          },
        ],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPost,
      })

      const post = await getPostBySlugForLocale('test-post', 'en')

      expect(post).not.toBeNull()
      expect(post?.titleEn).toBe('Test Post')
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('where[slugEn][equals]='),
        expect.objectContaining({ credentials: 'include' })
      )
    })

    it('should return post for valid slug in Chinese', async () => {
      const mockPost = {
        docs: [
          {
            id: 1,
            titleEn: 'Test Post',
            titleZh: '测试文章',
            slugEn: 'test-post',
            slugZh: 'ce-shi-wen-zhang',
            category: { id: 1, titleEn: 'Tech', titleZh: '技术' },
            contentEn: { root: { type: 'root', children: [] } },
            status: 'published',
            heroImage: null,
            publishedAt: '2024-01-01T00:00:00Z',
            excerptEn: 'Test excerpt',
            updatedAt: '2024-01-01T00:00:00Z',
            createdAt: '2024-01-01T00:00:00Z',
          },
        ],
        totalDocs: 1,
        page: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      }

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => mockPost,
      })

      const post = await getPostBySlugForLocale('ce-shi-wen-zhang', 'zh')

      expect(post).not.toBeNull()
      expect(post?.titleZh).toBe('测试文章')
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('where[slugZh][equals]='),
        expect.objectContaining({ credentials: 'include' })
      )
    })

    it('should return null when post not found', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ docs: [] }),
      })

      const post = await getPostBySlugForLocale('non-existent', 'en')

      expect(post).toBeNull()
    })
  })
})
