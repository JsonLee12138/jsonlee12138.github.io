import { getPayload } from 'payload'
import configPromise from '../payload.config'

interface RawPost {
  id: number
  title: string
  slug: string
  content: any
  excerpt?: string
  category: number
  status: 'draft' | 'published'
  heroImage?: number
  publishedAt?: string
  createdAt: string
  updatedAt: string
}

interface MigratedPost {
  id: number
  title: string
  status: 'success' | 'skipped' | 'error'
  message?: string
}

/**
 * Migration script to convert single-field posts to bilingual structure
 * Copies existing values to both EN and ZH fields
 */
async function migrate() {
  console.log('Starting i18n posts migration...')
  console.log('---')

  const config = await configPromise
  const payload = await getPayload({ config })

  // Fetch all existing posts
  const posts = await payload.find<RawPost>({
    collection: 'posts',
    limit: 1000,
    depth: 0,
  })

  console.log(`Found ${posts.docs.length} posts to migrate`)
  console.log('---')

  const results: MigratedPost[] = []
  let successCount = 0
  let errorCount = 0

  for (const post of posts.docs) {
    try {
      // Check if already migrated (has titleEn field)
      if ('titleEn' in post) {
        console.log(`Skipped: ${post.slug} (already migrated)`)
        results.push({ id: post.id, title: post.title, status: 'skipped', message: 'Already migrated' })
        continue
      }

      // Build migration data - copy single fields to both EN and ZH
      const migrationData: Record<string, any> = {
        titleEn: post.title,
        titleZh: post.title,
        slugEn: post.slug,
        slugZh: post.slug,
        contentEn: post.content,
        contentZh: post.content,
      }

      // Copy excerpt if exists
      if (post.excerpt) {
        migrationData.excerptEn = post.excerpt
        migrationData.excerptZh = post.excerpt
      }

      // Update the post with new bilingual fields
      await payload.update({
        collection: 'posts',
        id: post.id,
        data: migrationData,
      })

      console.log(`Migrated: ${post.title} (${post.slug})`)
      results.push({ id: post.id, title: post.title, status: 'success' })
      successCount++

    } catch (error) {
      console.error(`Error migrating post ${post.id}:`, error)
      results.push({
        id: post.id,
        title: post.title,
        status: 'error',
        message: String(error),
      })
      errorCount++
    }
  }

  console.log('---')
  console.log('Migration Summary:')
  console.log(`  Success: ${successCount}`)
  console.log(`  Skipped: ${results.filter(r => r.status === 'skipped').length}`)
  console.log(`  Errors:  ${errorCount}`)
  console.log(`  Total:   ${posts.docs.length}`)
  console.log('---')
  console.log('Migration completed successfully')
}

migrate().catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})
