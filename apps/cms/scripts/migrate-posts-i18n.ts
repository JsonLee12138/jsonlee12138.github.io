import { Client } from 'pg'

interface PostRow {
  id: number
  title: string
  slug: string
  content: any
  excerpt: string | null
}

interface MigratedPost {
  id: number
  title: string
  status: 'success' | 'skipped' | 'error'
  message?: string
}

/**
 * Migration script to convert single-field posts to bilingual structure
 * Uses direct PostgreSQL connection to avoid Payload schema sync issues
 * Copies existing values to both EN and ZH fields
 */
async function migrate() {
  console.log('Starting i18n posts migration (direct DB)...')
  console.log('---')

  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
  })

  await client.connect()
  console.log('Connected to database')

  try {
    // Check if migration already ran by checking for title_en column
    const columnCheck = await client.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'posts' AND column_name = 'title_en'
    `)

    if (columnCheck.rows.length === 0) {
      console.log('Adding bilingual columns to posts table...')

      // Add new bilingual columns
      await client.query(`
        ALTER TABLE posts
        ADD COLUMN IF NOT EXISTS title_en TEXT,
        ADD COLUMN IF NOT EXISTS title_zh TEXT,
        ADD COLUMN IF NOT EXISTS slug_en TEXT,
        ADD COLUMN IF NOT EXISTS slug_zh TEXT,
        ADD COLUMN IF NOT EXISTS content_en JSONB,
        ADD COLUMN IF NOT EXISTS content_zh JSONB,
        ADD COLUMN IF NOT EXISTS excerpt_en TEXT,
        ADD COLUMN IF NOT EXISTS excerpt_zh TEXT
      `)
      console.log('Columns added successfully')
    }

    // Fetch all existing posts
    const result = await client.query<PostRow>(`
      SELECT id, title, slug, content, excerpt FROM posts
    `)

    console.log(`Found ${result.rows.length} posts to migrate`)
    console.log('---')

    let successCount = 0
    let errorCount = 0

    for (const post of result.rows) {
      try {
        // Check if already migrated
        const checkResult = await client.query<{ title_en: string | null }>(`
          SELECT title_en FROM posts WHERE id = $1
        `, [post.id])

        if (checkResult.rows[0]?.title_en) {
          console.log(`Skipped: ${post.slug} (already migrated)`)
          continue
        }

        // Update post with bilingual fields
        await client.query(`
          UPDATE posts SET
            title_en = $1,
            title_zh = $2,
            slug_en = $3,
            slug_zh = $4,
            content_en = $5,
            content_zh = $6,
            excerpt_en = $7,
            excerpt_zh = $8
          WHERE id = $9
        `, [
          post.title,
          post.title,
          post.slug,
          post.slug,
          JSON.stringify(post.content),
          JSON.stringify(post.content),
          post.excerpt,
          post.excerpt,
          post.id,
        ])

        console.log(`Migrated: ${post.title} (${post.slug})`)
        successCount++

      } catch (error) {
        console.error(`Error migrating post ${post.id}:`, error)
        errorCount++
      }
    }

    console.log('---')
    console.log('Migration Summary:')
    console.log(`  Success: ${successCount}`)
    console.log(`  Errors:  ${errorCount}`)
    console.log(`  Total:   ${result.rows.length}`)
    console.log('---')
    console.log('Migration completed successfully')

  } finally {
    await client.end()
  }
}

migrate().catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})
