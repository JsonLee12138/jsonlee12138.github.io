import { migrate } from 'payload'
import config from '../payload.config.js'

async function runMigrate() {
  await migrate({
    config,
    acceptAllChanges: true,
  })

  console.log('Migration completed successfully')
}

runMigrate().catch((error) => {
  console.error('Migration failed:', error)
  process.exit(1)
})
