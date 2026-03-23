/**
 * TypeScript types for Payload CMS Post API
 * These types match the Payload CMS schema defined in apps/cms/src/collections/Posts.ts
 */

/**
 * Category interface for blog post categories
 * Mirrors the Categories collection in Payload CMS
 */
export interface Category {
  id: number;
  slug: string;
  titleEn: string;
  titleZh: string;
}

/**
 * Media interface for uploaded images
 * Mirrors the Media collection in Payload CMS
 */
export interface Media {
  url: string;
  alt: string;
  width: number;
  height: number;
}

/**
 * Post interface for blog posts
 * Mirrors the Posts collection in Payload CMS with flattened relations
 */
export interface Post {
  id: number;
  title: string;
  slug: string;
  /** Category ID extracted from the category relation */
  category: number;
  /** English category name extracted from category relation */
  categoryNameEn: string;
  /** Chinese category name extracted from category relation */
  categoryNameZh: string;
  /** Content as HTML string after Lexical serialization */
  content: string;
  status: 'draft' | 'published';
  /** Hero image data or null if not set */
  heroImage: Media | null;
  /** Publication date, null for draft posts */
  publishedAt: string | null;
  /** Short excerpt/summary of the post */
  excerpt: string | null;
  updatedAt: string;
  createdAt: string;
}

/**
 * API response structure for paginated post lists
 * Matches Payload CMS pagination response format
 */
export interface PostsApiResponse {
  docs: Post[];
  totalDocs: number;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

/**
 * Comment interface for blog post comments
 * Mirrors the Comments collection in Payload CMS
 */
export interface Comment {
  id: number;
  name: string;
  email: string;
  content: string;
  postId: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

/**
 * API response structure for comments
 * Matches Payload CMS response format
 */
export interface CommentsApiResponse {
  docs: Comment[];
  totalDocs: number;
}
