import type { CollectionConfig } from 'payload'

export const Categories: CollectionConfig = {
  slug: 'categories',
  admin: {
    useAsTitle: 'titleEn',
    defaultColumns: ['slug', 'titleEn', 'titleZh'],
  },
  fields: [
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'titleEn',
      type: 'text',
      required: true,
      label: 'Title (English)',
    },
    {
      name: 'titleZh',
      type: 'text',
      required: true,
      label: 'Title (Chinese)',
    },
  ],
  timestamps: true,
}
