import type { APIRoute } from 'astro'

interface CommentRequestBody {
  name: string
  email: string
  content: string
  postId: number
}

interface ApiResponse {
  success: boolean
  error?: string
}

// Email validation regex
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Get Payload URL from environment or default to localhost
const PAYLOAD_URL = import.meta.env.PAYLOAD_PUBLIC_SERVER_URL || 'http://localhost:3001'

/**
 * POST /api/comments
 * Handles comment submission and forwards to Payload CMS
 */
export const POST: APIRoute = async ({ request }): Promise<Response> => {
  try {
    // Parse request body
    const body: CommentRequestBody = await request.json()
    const { name, email, content, postId } = body

    // Server-side validation
    // Name: required, 2-50 chars
    if (!name || typeof name !== 'string') {
      return Response.json(
        { success: false, error: 'Name is required' },
        { status: 400 }
      )
    }
    const trimmedName = name.trim()
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      return Response.json(
        { success: false, error: 'Name must be between 2 and 50 characters' },
        { status: 400 }
      )
    }

    // Email: required, valid format
    if (!email || typeof email !== 'string') {
      return Response.json(
        { success: false, error: 'Email is required' },
        { status: 400 }
      )
    }
    const trimmedEmail = email.trim()
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return Response.json(
        { success: false, error: 'Invalid email format' },
        { status: 400 }
      )
    }

    // Content: required, 10-1000 chars
    if (!content || typeof content !== 'string') {
      return Response.json(
        { success: false, error: 'Content is required' },
        { status: 400 }
      )
    }
    const trimmedContent = content.trim()
    if (trimmedContent.length < 10 || trimmedContent.length > 1000) {
      return Response.json(
        { success: false, error: 'Content must be between 10 and 1000 characters' },
        { status: 400 }
      )
    }

    // Post ID: required, positive integer
    if (!postId || typeof postId !== 'number' || !Number.isInteger(postId) || postId <= 0) {
      return Response.json(
        { success: false, error: 'Invalid post ID' },
        { status: 400 }
      )
    }

    // Extract client info for spam tracking
    const ipAddress =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      'unknown'

    const userAgent = request.headers.get('user-agent') || 'unknown'

    // Forward to Payload CMS
    const payloadResponse = await fetch(`${PAYLOAD_URL}/api/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: trimmedName,
        email: trimmedEmail,
        content: trimmedContent,
        post: postId,
        status: 'pending',
        ipAddress,
        userAgent,
      }),
    })

    if (!payloadResponse.ok) {
      const errorData = await payloadResponse.text()
      console.error('Payload CMS error:', errorData)
      return Response.json(
        { success: false, error: 'Failed to save comment' },
        { status: 500 }
      )
    }

    // Success - comment submitted
    return Response.json({ success: true }, { status: 201 })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json(
        { success: false, error: 'Invalid JSON body' },
        { status: 400 }
      )
    }

    console.error('Unexpected error in comment submission:', error)
    return Response.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
