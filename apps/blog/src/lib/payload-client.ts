import type { Post, PostsApiResponse, Comment } from '../types/post'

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
 * @param options - Optional options for the request
 * @param options.includeDrafts - If true, include draft posts in the search (requires authentication)
 * @param options.request - The request object to extract auth cookies from (required when includeDrafts is true)
 * @returns Promise resolving to the post or null if not found
 */
export async function getPostBySlug(
  slug: string,
  options?: { includeDrafts?: boolean; request?: Request }
): Promise<Post | null> {
  try {
    // Build headers with auth cookie if provided
    const headers: HeadersInit = {}
    if (options?.request) {
      const cookie = options.request.headers.get('cookie')
      if (cookie) {
        ;(headers as { cookie?: string }).cookie = cookie
      }
    }

    // Build URL - include status filter if requesting drafts
    let url = `${PAYLOAD_URL}/api/posts?where[slug][equals]=${encodeURIComponent(slug)}`
    if (options?.includeDrafts) {
      // When includeDrafts is true, we don't filter by status
      // The auth cookie will allow access to draft posts
    } else {
      // Default: only fetch published posts
      url += '&where[status][equals]=published'
    }

    const response = await fetch(url, {
      headers,
      credentials: 'include',
    })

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

/**
 * Fetches approved comments for a specific post from Payload CMS
 * @param postId - The post ID to fetch comments for
 * @returns Promise resolving to array of approved comments (without email field)
 */
export async function getCommentsByPost(postId: number): Promise<Omit<Comment, 'email'>[]> {
  try {
    const url = `${PAYLOAD_URL}/api/comments?where[post][equals]=${postId}&where[status][equals]=approved&sort=createdAt&limit=100`

    const response = await fetch(url)

    if (!response.ok) {
      console.error(`Failed to fetch comments for post ${postId}: ${response.status}`)
      return []
    }

    const data = await response.json()

    // Strip email field from comments for privacy
    return (data.docs || []).map((comment: Comment) => {
      const { email: _, ...commentWithoutEmail } = comment
      return commentWithoutEmail
    })
  } catch (error) {
    console.error(`Error fetching comments for post ${postId}:`, error)
    return []
  }
}
