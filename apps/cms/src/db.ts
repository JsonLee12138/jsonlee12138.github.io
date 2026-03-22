import { postgresAdapter } from '@payloadcms/db-postgresql'

export const db = postgresAdapter({
  pool: {
    connectionString: process.env.DATABASE_URL,
  },
  prodMigrations: false,
})
