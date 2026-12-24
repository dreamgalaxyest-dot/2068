type AuthError = { status?: number; code?: string; message?: string } | null | undefined

/** Plain-language sign-up failure reasons, so the player is told what to fix instead of a generic message. */
export function signUpErrorMessage(error: AuthError): string {
  if (!error) return 'Could not create your account. Try again.'
  if (error.status === 429) return 'Too many attempts. Wait a minute, then try again.'
  if (error.code?.startsWith('USER_ALREADY_EXISTS')) return 'An account with this email already exists. Sign in instead.'
  if (error.code === 'PASSWORD_TOO_SHORT') return 'Use a password with at least 8 characters.'
  if (error.code === 'PASSWORD_TOO_LONG') return 'That password is too long. Use 128 characters or fewer.'
  if (error.code === 'INVALID_EMAIL') return 'Enter a valid email address.'
  if (error.status === 403) return 'This sign-up was blocked. Reload the page and try again.'
  if (error.status && error.status >= 500) return 'The server had a problem. Try again in a moment.'
  if (!error.status || error.status === 0) return 'Could not reach the server. Check your connection and try again.'
  return 'Could not create your account. Check your details and try again.'
}

/** Plain-language sign-in failure reasons, so a rate limit or outage is not mistaken for a wrong password. */
export function signInErrorMessage(error: AuthError): string {
  if (!error) return 'Sign in failed. Try again.'
  if (error.status === 429) return 'Too many attempts. Wait a minute, then try again.'
  if (error.code === 'EMAIL_NOT_VERIFIED') return 'Verify your email first. Check your inbox for the verification link.'
  if (error.status === 403) return 'This sign-in was blocked. Reload the page and try again.'
  if (error.status && error.status >= 500) return 'The server had a problem. Try again in a moment.'
  if (!error.status || error.status === 0) return 'Could not reach the server. Check your connection and try again.'
  return 'Invalid email or password.'
}
