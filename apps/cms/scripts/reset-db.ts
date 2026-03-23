import { Pool } from 'pg'

async function resetDatabase() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
  })

  console.log('Connecting to database...')
  const client = await pool.connect()

  try {
    console.log('Dropping tables and types...')

    // Drop all Payload CMS tables
    const tables = [
      'payload_migrations',
      'payload_preferences_rels',
      'payload_preferences',
      'payload_locked_documents_rels',
      'payload_locked_documents',
      'payload_kv',
      'comments',
      'categories',
      'users_sessions',
      'users',
      'media',
      '_posts_v',
      'posts',
    ]

    for (const table of tables) {
      await client.query(`DROP TABLE IF EXISTS "${table}" CASCADE`)
      console.log(`  Dropped: ${table}`)
    }

    // Drop enum types
    const types = [
      'enum_posts_status',
      'enum__posts_v_version_status',
      'enum_comments_status',
    ]

    for (const type of types) {
      await client.query(`DROP TYPE IF EXISTS "${type}" CASCADE`)
      console.log(`  Dropped: ${type}`)
    }

    console.log('\nDatabase reset complete!')
    console.log('Restart Payload CMS to recreate schema.')
  } catch (error) {
    console.error('Error resetting database:', error)
    throw error
  } finally {
    client.release()
    await pool.end()
  }
}

resetDatabase().catch((err) => {
  console.error(err)
  process.exit(1)
})
