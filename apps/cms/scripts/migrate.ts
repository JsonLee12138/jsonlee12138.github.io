import { getPayload } from 'payload'
import configPromise from '../payload.config.js'

async function runMigrate() {
  const config = await configPromise
  const payload = await getPayload({ config })

  await payload.migrate({
    acceptAllChanges: true,
  })

  console.log('Migration completed successfully')
  process.exit(0)
}

runMigrate().catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})
