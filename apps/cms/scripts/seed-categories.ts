import { getPayload } from 'payload'
import config from '../payload.config'
import { db } from '../src/db'

async function seedCategories() {
  const payload = await getPayload({ config })
  await db.connect(payload)

  const categories = [
    { slug: 'tech', titleEn: 'Technology', titleZh: '技术' },
    { slug: 'project', titleEn: 'Project', titleZh: '项目' },
    { slug: 'life', titleEn: 'Life', titleZh: '生活' },
  ]

  console.log('Seeding categories...')

  for (const cat of categories) {
    // Check if exists by slug
    const existing = await payload.find({
      collection: 'categories',
      where: { slug: { equals: cat.slug } },
    })

    if (existing.docs.length === 0) {
      await payload.create({
        collection: 'categories',
        data: cat,
      })
      console.log(`Created category: ${cat.slug}`)
    } else {
      console.log(`Category exists: ${cat.slug}`)
    }
  }

  console.log('Category seeding completed.')
  process.exit(0)
}

seedCategories().catch((error) => {
  console.error('Failed to seed categories:', error)
  process.exit(1)
})
