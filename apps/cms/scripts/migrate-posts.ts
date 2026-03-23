import { getPayload } from 'payload'
import configPromise from '../payload.config'
import * as fs from 'fs'
import * as path from 'path'
import matter from 'gray-matter'
import { convertMarkdownToLexical } from '@payloadcms/richtext-lexical'
import type { SanitizedServerEditorConfig } from '@payloadcms/richtext-lexical'

const BLOG_DIR = path.join(process.cwd(), '../blog/src/content/blog')

interface Frontmatter {
  title: string
  description: string
  pubDate: string
  heroImage?: string
  category?: string
  draft?: boolean
}

interface MigratedPost {
  slug: string
  status: 'success' | 'skipped' | 'error'
  message?: string
}

/**
 * Parse publication date from frontmatter format
 * e.g., 'Jul 08 2022' -> Date object
 */
function parsePubDate(pubDate: string): Date {
  // Handle format: 'Jul 08 2022'
  const months: Record<string, number> = {
    Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
    Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11
  }

  const parts = pubDate.split(' ')
  if (parts.length === 3) {
    const [monthStr, dayStr, yearStr] = parts
    const month = months[monthStr] ?? 0
    const day = parseInt(dayStr, 10)
    const year = parseInt(yearStr, 10)
    return new Date(year, month, day)
  }

  // Fallback to native parsing
  const parsed = new Date(pubDate)
  if (isNaN(parsed.getTime())) {
    return new Date() // Default to now if unparseable
  }
  return parsed
}

/**
 * Determine category slug based on post content analysis
 * Default to 'tech' if unable to determine
 */
function determineCategorySlug(frontmatter: Frontmatter, content: string): string {
  // Check frontmatter first
  if (frontmatter.category) {
    return frontmatter.category.toLowerCase()
  }

  // Simple content-based heuristic
  const contentLower = content.toLowerCase()
  const titleLower = frontmatter.title.toLowerCase()

  // Tech indicators
  const techKeywords = ['code', 'component', 'astro', 'react', 'typescript', 'javascript', 'web', 'development', 'tech', 'mdx', 'markdown']
  if (techKeywords.some(kw => contentLower.includes(kw) || titleLower.includes(kw))) {
    return 'tech'
  }

  // Project indicators
  const projectKeywords = ['project', 'portfolio', 'work', 'case study']
  if (projectKeywords.some(kw => contentLower.includes(kw) || titleLower.includes(kw))) {
    return 'project'
  }

  // Life indicators
  const lifeKeywords = ['life', 'personal', 'thoughts', 'reflection']
  if (lifeKeywords.some(kw => contentLower.includes(kw) || titleLower.includes(kw))) {
    return 'life'
  }

  // Default to tech
  return 'tech'
}

/**
 * Look up category ID by slug from the database
 */
async function getCategoryIdBySlug(payload: Awaited<ReturnType<typeof getPayload>>, slug: string): Promise<number | null> {
  try {
    const result = await payload.find({
      collection: 'categories',
      where: { slug: { equals: slug } },
      depth: 0,
    })

    if (result.docs.length > 0) {
      return result.docs[0].id
    }
    return null
  } catch (error) {
    console.error(`Error looking up category "${slug}":`, error)
    return null
  }
}

/**
 * Check if a post with the given slug already exists
 */
async function postExists(payload: Awaited<ReturnType<typeof getPayload>>, slug: string): Promise<boolean> {
  try {
    const result = await payload.find({
      collection: 'posts',
      where: { slugEn: { equals: slug } },
      depth: 0,
    })
    return result.docs.length > 0
  } catch (error) {
    console.error(`Error checking if post "${slug}" exists:`, error)
    return false
  }
}

/**
 * Main migration function
 */
async function migratePosts(force = false) {
  const config = await configPromise
  const payload = await getPayload({ config })

  console.log('Starting post migration...')
  console.log(`Blog directory: ${BLOG_DIR}`)
  console.log(`Force mode: ${force ? 'ON' : 'OFF'}`)
  console.log('---')

  // Get editor config from payload for Markdown conversion
  const editorConfig = payload.config.editor

  // Read all .md and .mdx files
  const files = fs.readdirSync(BLOG_DIR)
    .filter(file => file.endsWith('.md') || file.endsWith('.mdx'))

  console.log(`Found ${files.length} posts to migrate`)
  console.log('---')

  const results: MigratedPost[] = []
  let successCount = 0
  let skippedCount = 0
  let errorCount = 0

  for (const file of files) {
    const filePath = path.join(BLOG_DIR, file)
    const slug = path.basename(file, path.extname(file))

    try {
      // Check for duplicates
      const exists = await postExists(payload, slug)
      if (exists && !force) {
        console.log(`Skipped: ${slug} (already exists)`)
        results.push({ slug, status: 'skipped', message: 'Already exists' })
        skippedCount++
        continue
      }

      // Read and parse frontmatter
      const fileContent = fs.readFileSync(filePath, 'utf-8')
      const matterResult = matter(fileContent)
      const frontmatter = matterResult.data as Frontmatter
      const content = matterResult.content

      // Determine category
      const categorySlug = determineCategorySlug(frontmatter, content)
      const categoryId = await getCategoryIdBySlug(payload, categorySlug)

      if (!categoryId) {
        console.error(`Category not found: ${categorySlug}. Using default.`)
      }

      // Convert Markdown to Lexical
      let lexicalContent: any
      try {
        lexicalContent = convertMarkdownToLexical({
          editorConfig: editorConfig as SanitizedServerEditorConfig,
          markdown: content,
        })
      } catch (conversionError) {
        console.warn(`Warning: Failed to convert ${slug} to Lexical, using raw markdown:`, conversionError)
        // Fallback: wrap raw markdown in a simple Lexical structure
        lexicalContent = {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: content }],
              },
            ],
            direction: 'ltr',
            format: '',
            indent: 0,
            version: 1,
          },
        }
      }

      // Build post data with bilingual fields
      const postData: Record<string, unknown> = {
        titleEn: frontmatter.title,
        titleZh: frontmatter.title, // Copy to Chinese, can be edited later
        slugEn: slug,
        slugZh: slug, // Copy to Chinese, can be edited later
        excerptEn: frontmatter.description,
        excerptZh: frontmatter.description,
        publishedAt: parsePubDate(frontmatter.pubDate),
        status: frontmatter.draft ? 'draft' : 'published',
        contentEn: lexicalContent,
        contentZh: lexicalContent, // Copy to Chinese, can be edited later
      }

      // Add category if found
      if (categoryId) {
        postData.category = categoryId
      }

      // Create the post
      await payload.create({
        collection: 'posts',
        data: postData,
      })

      console.log(`Migrated: ${slug}`)
      results.push({ slug, status: 'success' })
      successCount++

    } catch (error) {
      console.error(`Error migrating ${slug}:`, error)
      results.push({ slug, status: 'error', message: String(error) })
      errorCount++
    }
  }

  console.log('---')
  console.log('Migration Summary:')
  console.log(`  Success: ${successCount}`)
  console.log(`  Skipped: ${skippedCount}`)
  console.log(`  Errors:  ${errorCount}`)
  console.log(`  Total:   ${files.length}`)

  process.exit(errorCount > 0 ? 1 : 0)
}

// Run migration
const forceFlag = process.argv.includes('--force')
migratePosts(forceFlag).catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})
