import type { Post, PostsApiResponse } from '../types/post'

/**
 * Payload CMS API client for fetching blog posts
 * Uses environment variable PAYLOAD_PUBLIC_SERVER_URL or defaults to localhost:3001
 */

const PAYLOAD_URL = process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3001'

/**
 * Raw post type as returned by Payload API (before transformation)
 */
interface RawPost {
  id: number
  title: string
  slug: string
  category: number | { id: number; titleEn: string; titleZh: string }
  content: { root: { type: string; children: unknown[] } }
  status: 'draft' | 'published'
  heroImage?: { url?: string | null; alt?: string | null; width?: number | null; height?: number | null } | null
  publishedAt?: string | null
  excerpt?: string | null
  updatedAt: string
  createdAt: string
}

/**
 * Raw API response type from Payload CMS
 */
interface RawPostsApiResponse {
  docs: RawPost[]
  totalDocs: number
  page: number
  totalPages: number
  hasNextPage: boolean
  hasPrevPage: boolean
}

/**
 * Transforms a raw post from Payload API into our flattened Post type
 * Extracts category names from the category relation
 */
function transformPost(post: RawPost): Post {
  const category = typeof post.category === 'object' ? post.category : null

  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    category: typeof post.category === 'number' ? post.category : post.category?.id || 0,
    categoryNameEn: category?.titleEn || 'Uncategorized',
    categoryNameZh: category?.titleZh || '未分类',
    content: JSON.stringify(post.content),
    status: post.status,
    heroImage: post.heroImage
      ? {
          url: post.heroImage.url || '',
          alt: post.heroImage.alt || '',
          width: post.heroImage.width || 0,
          height: post.heroImage.height || 0,
        }
      : null,
    publishedAt: post.publishedAt || null,
    excerpt: post.excerpt || null,
    updatedAt: post.updatedAt,
    createdAt: post.createdAt,
  }
}

/**
 * Fetches published posts from Payload CMS
 * @param options - Optional pagination options
 * @param options.limit - Number of posts to fetch (default: 10)
 * @param options.page - Page number (default: 1)
 * @returns Promise resolving to array of published posts
 */
export async function getPublishedPosts(
  options?: { limit?: number; page?: number }
): Promise<Post[]> {
  const limit = options?.limit || 10
  const page = options?.page || 1

  try {
    const url = `${PAYLOAD_URL}/api/posts?where[status][equals]=published&sort=-publishedAt&limit=${limit}&page=${page}`

    const response = await fetch(url)

    if (!response.ok) {
      console.error(`Failed to fetch published posts: ${response.status}`)
      return []
    }

    const data: RawPostsApiResponse = await response.json()

    return data.docs.map(transformPost)
  } catch (error) {
    console.error('Error fetching published posts:', error)
    return []
  }
}

/**
 * Fetches a single post by its slug
 * @param slug - The post slug to fetch
 * @returns Promise resolving to the post or null if not found
 */
export async function getPostBySlug(slug: string): Promise<Post | null> {
  try {
    const url = `${PAYLOAD_URL}/api/posts?where[slug][equals]=${encodeURIComponent(slug)}`

    const response = await fetch(url)

    if (!response.ok) {
      console.error(`Failed to fetch post "${slug}": ${response.status}`)
      return null
    }

    const data: RawPostsApiResponse = await response.json()

    if (data.docs.length === 0) {
      return null
    }

    return transformPost(data.docs[0])
  } catch (error) {
    console.error(`Error fetching post "${slug}":`, error)
    return null
  }
}

/**
 * Fetches draft posts from Payload CMS
 * Requires authentication cookie to be sent with requests
 * @param options - Optional pagination options
 * @param options.limit - Number of posts to fetch (default: 10)
 * @returns Promise resolving to array of draft posts
 */
export async function getDraftPosts(options?: { limit?: number }): Promise<Post[]> {
  const limit = options?.limit || 10

  try {
    const url = `${PAYLOAD_URL}/api/posts?where[status][equals]=draft&sort=-updatedAt&limit=${limit}`

    const response = await fetch(url)

    if (!response.ok) {
      console.error(`Failed to fetch draft posts: ${response.status}`)
      return []
    }

    const data: RawPostsApiResponse = await response.json()

    return data.docs.map(transformPost)
  } catch (error) {
    console.error('Error fetching draft posts:', error)
    return []
  }
}
