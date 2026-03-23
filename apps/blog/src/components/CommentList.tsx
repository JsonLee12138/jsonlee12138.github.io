'use client'

import type { Comment } from '../types/post'

interface CommentListProps {
  comments: Omit<Comment, 'email'>[]
  locale: 'en' | 'zh'
}

// Translations for comment list
const translations = {
  en: {
    noComments: 'No comments yet',
    commentsCount: (count: number) => `${count} Comment${count !== 1 ? 's' : ''}`,
  },
  zh: {
    noComments: '暂无评论',
    commentsCount: (count: number) => `${count} 条评论`,
  },
}

// Format date to locale string
function formatDate(dateString: string, locale: 'en' | 'zh'): string {
  try {
    const date = new Date(dateString)
    return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date)
  } catch {
    return dateString
  }
}

// @unocss-include
export default function CommentList({ comments, locale }: CommentListProps) {
  const t = translations[locale]

  // Empty state
  if (!comments || comments.length === 0) {
    return (
      <div className="mt-8 py-8 text-center text-gray-500 bg-surface rounded-lg border border-border">
        <p className="text-sm">{t.noComments}</p>
      </div>
    )
  }

  return (
    <section className="mt-16 border-t border-border pt-8">
      <h3 className="text-xl font-serif font-semibold text-ink mb-6">
        {t.commentsCount(comments.length)}
      </h3>

      <div className="space-y-6">
        {comments.map((comment) => (
          <article
            key={comment.id}
            className="bg-surface border border-border rounded-lg p-6"
          >
            <header className="mb-3">
              <div className="flex items-baseline justify-between">
                <h4 className="font-serif text-lg font-semibold text-ink">
                  {comment.name}
                </h4>
                <time
                  dateTime={comment.createdAt}
                  className="text-sm text-gray-500"
                >
                  {formatDate(comment.createdAt, locale)}
                </time>
              </div>
            </header>

            <div className="text-graphite leading-relaxed whitespace-pre-wrap">
              {comment.content}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
