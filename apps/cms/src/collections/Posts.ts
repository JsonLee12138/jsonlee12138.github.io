import type { CollectionConfig } from 'payload'

export const Posts: CollectionConfig = {
  slug: 'posts',
  admin: {
    useAsTitle: 'titleEn',
    defaultColumns: ['slugEn', 'titleEn', 'titleZh', 'status'],
  },
  access: {
    read: ({ req }) => {
      // Allow public access to published posts
      if (req.query.status !== 'published') {
        return { status: { equals: 'published' } }
      }
      return true
    },
  },
  fields: [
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
    {
      name: 'slugEn',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'Slug (English)',
    },
    {
      name: 'slugZh',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'Slug (Chinese)',
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
      required: true,
      index: true,
    },
    {
      name: 'contentEn',
      type: 'richText',
      required: false,
      label: 'Content (English)',
    },
    {
      name: 'contentZh',
      type: 'richText',
      required: false,
      label: 'Content (Chinese)',
    },
    {
      name: 'status',
      type: 'select',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
      ],
      defaultValue: 'draft',
      required: true,
    },
    {
      name: 'heroImage',
      type: 'upload',
      relationTo: 'media',
    },
    {
      name: 'publishedAt',
      type: 'date',
      required: true,
      admin: {
        condition: (data) => data?.status === 'published',
      },
    },
    {
      name: 'excerptEn',
      type: 'textarea',
      label: 'Excerpt (English)',
    },
    {
      name: 'excerptZh',
      type: 'textarea',
      label: 'Excerpt (Chinese)',
    },
  ],
  versions: {
    drafts: true,
  },
  timestamps: true,
}
