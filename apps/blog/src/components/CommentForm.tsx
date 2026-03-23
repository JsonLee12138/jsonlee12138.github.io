'use client'

import { useState, type FormEvent, type ChangeEvent } from 'react'

interface CommentFormData {
  name: string
  email: string
  content: string
}

interface FormErrors {
  name?: string
  email?: string
  content?: string
}

type FormStatus = 'idle' | 'submitting' | 'success' | 'error'

interface BlogMessages {
  commentFormTitle: string
  commentFormName: string
  commentFormEmail: string
  commentFormContent: string
  commentFormSubmit: string
  commentFormSuccess: string
  commentFormError: string
  commentFormRequired: string
  commentFormInvalidEmail: string
}

interface Props {
  postId: number
  locale: 'en' | 'zh'
  messages: BlogMessages
}

// Email validation regex
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// @unocss-include
export default function CommentForm({ postId, locale: _, messages }: Props) {
  const [formData, setFormData] = useState<CommentFormData>({
    name: '',
    email: '',
    content: '',
  })

  const [errors, setErrors] = useState<FormErrors>({})
  const [status, setStatus] = useState<FormStatus>('idle')

  const validateField = (field: keyof CommentFormData, value: string): string | undefined => {
    switch (field) {
      case 'name':
        if (!value || value.trim() === '') {
          return messages.commentFormRequired
        }
        if (value.trim().length < 2) {
          return messages.commentFormRequired
        }
        return undefined

      case 'email':
        if (!value || value.trim() === '') {
          return messages.commentFormRequired
        }
        if (!EMAIL_REGEX.test(value)) {
          return messages.commentFormInvalidEmail
        }
        return undefined

      case 'content':
        if (!value || value.trim() === '') {
          return messages.commentFormRequired
        }
        if (value.trim().length < 10) {
          return 'Min 10 characters'
        }
        if (value.length > 1000) {
          return 'Max 1000 characters'
        }
        return undefined

      default:
        return undefined
    }
  }

  const handleChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))

    // Clear error when user starts typing
    if (errors[name as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }))
    }
  }

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {}

    const nameError = validateField('name', formData.name)
    if (nameError) newErrors.name = nameError

    const emailError = validateField('email', formData.email)
    if (emailError) newErrors.email = emailError

    const contentError = validateField('content', formData.content)
    if (contentError) newErrors.content = contentError

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!validateForm()) {
      return
    }

    setStatus('submitting')

    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: formData.name.trim(),
          email: formData.email.trim(),
          content: formData.content.trim(),
          postId,
        }),
      })

      const result = await response.json()

      if (response.ok && result.success) {
        setStatus('success')
        setFormData({ name: '', email: '', content: '' })
        setErrors({})
      } else {
        setStatus('error')
      }
    } catch (error) {
      console.error('Failed to submit comment:', error)
      setStatus('error')
    }
  }

  const renderInput = (
    name: keyof CommentFormData,
    type: 'text' | 'email' | 'textarea',
    label: string,
    rows?: number
  ) => {
    const hasError = !!errors[name]
    const inputId = `comment-${name}`
    const errorId = `${inputId}-error`

    const baseClasses = `
      w-full px-4 py-3 rounded-lg border bg-surface
      focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent
      transition-all duration-200
      ${hasError ? 'border-red-500 focus:ring-red-500' : 'border-border'}
      text-graphite placeholder-gray-400
    `.trim()

    const inputClasses = `${baseClasses} ${type === 'textarea' ? 'resize-y min-h-[120px]' : 'h-11'}`

    return (
      <div className="mb-5">
        <label htmlFor={inputId} className="block text-sm font-medium text-ink mb-2">
          {label}
          <span className="text-red-500 ml-1">*</span>
        </label>

        {type === 'textarea' ? (
          <textarea
            id={inputId}
            name={name}
            value={formData[name]}
            onChange={handleChange}
            rows={rows || 5}
            className={inputClasses}
            aria-invalid={hasError}
            aria-describedby={hasError ? errorId : undefined}
            placeholder={messages.commentFormContent}
          />
        ) : (
          <input
            id={inputId}
            name={name}
            type={type}
            value={formData[name]}
            onChange={handleChange}
            className={inputClasses}
            aria-invalid={hasError}
            aria-describedby={hasError ? errorId : undefined}
            placeholder={name === 'name' ? messages.commentFormName : messages.commentFormEmail}
          />
        )}

        {hasError && (
          <p id={errorId} className="mt-1.5 text-sm text-red-500" role="alert">
            {errors[name]}
          </p>
        )}
      </div>
    )
  }

  if (status === 'success') {
    return (
      <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
        <p className="text-green-700 font-medium">{messages.commentFormSuccess}</p>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
        <p className="text-red-700 font-medium mb-4">{messages.commentFormError}</p>
        <button
          onClick={() => setStatus('idle')}
          className="text-red-700 font-medium underline hover:no-underline"
        >
          Try again
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8" noValidate>
      <h3 className="text-xl font-serif font-semibold text-ink mb-6">
        {messages.commentFormTitle}
      </h3>

      {renderInput('name', 'text', messages.commentFormName)}
      {renderInput('email', 'email', messages.commentFormEmail)}
      {renderInput('content', 'textarea', messages.commentFormContent, 5)}

      <button
        type="submit"
        disabled={status === 'submitting'}
        className={`
          w-full md:w-auto px-8 py-3 rounded-lg font-medium
          transition-all duration-200
          focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2
          ${
            status === 'submitting'
              ? 'bg-gray-400 cursor-not-allowed text-white'
              : 'bg-ink text-white hover:bg-gray-800'
          }
        `.trim()}
      >
        {status === 'submitting' ? 'Submitting...' : messages.commentFormSubmit}
      </button>
    </form>
  )
}
