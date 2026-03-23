/**
 * Authentication middleware utilities for draft post access control
 *
 * Payload CMS uses cookie-based authentication with 'payload-token' cookie.
 * These utilities help check authentication status for restricting draft post visibility.
 */

/**
 * Extract the auth cookie from a request
 * @param request - The incoming request object
 * @returns The auth cookie value or undefined if not present
 */
export function getAuthCookie(request: Request): string | undefined {
  const cookieHeader = request.headers.get('cookie')
  if (!cookieHeader) return undefined

  // Parse cookies and look for payload-token
  const cookies = cookieHeader.split(';').map((c) => c.trim())
  for (const cookie of cookies) {
    if (cookie.startsWith('payload-token=')) {
      return cookie.slice('payload-token='.length)
    }
  }
  return undefined
}

/**
 * Check if the request is authenticated
 * @param request - The incoming request object
 * @returns true if payload-token cookie is present, false otherwise
 */
export function isAuthenticated(request: Request): boolean {
  return getAuthCookie(request) !== undefined
}
