import { buildConfig } from 'payload'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { Posts } from './src/collections/Posts'
import { Media } from './src/collections/Media'
import { Users } from './src/collections/Users'
import { Categories } from './src/collections/Categories'
import { Comments } from './src/collections/Comments'
import { db } from './src/db'

export default buildConfig({
  admin: {
    user: 'users',
    basePath: '/admin',
    autoLogin: {
      email: 'admin@example.com',
      password: 'admin',
      prefillOnly: true,
    },
  },
  collections: [Posts, Media, Users, Categories, Comments],
  editor: lexicalEditor(),
  db,
  secret: process.env.PAYLOAD_SECRET || '',
  serverURL: process.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3001',
  typescript: {
    outputFile: './src/payload-types.ts',
  },
})
