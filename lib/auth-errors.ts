/** Maps better-auth error codes/messages to short, user-facing copy. Safe on client and server. */
const SIGN_IN: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Incorrect email or password.',
  INVALID_PASSWORD: 'Incorrect email or password.',
  USER_NOT_FOUND: 'Incorrect email or password.',
  EMAIL_NOT_VERIFIED: 'Verify your email before signing in.',
  BANNED_USER: 'This account has been suspended.',
  TOO_MANY_REQUESTS: 'Too many attempts. Wait a moment and try again.',
  INVALID_EMAIL: 'Enter a valid email address.',
  ACCOUNTS_NOT_CONFIGURED: 'Sign-in is not configured on this environment yet.',
}

const SIGN_UP: Record<string, string> = {
  USER_ALREADY_EXISTS: 'An account with that email already exists.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account with that email already exists.',
  INVALID_EMAIL: 'Enter a valid email address.',
  PASSWORD_TOO_SHORT: 'Password must be at least 8 characters.',
  PASSWORD_TOO_LONG: 'That password is too long.',
  EMAIL_NOT_VERIFIED: 'Check your inbox to verify your email.',
  ACCOUNTS_NOT_CONFIGURED: 'Sign-up is not configured on this environment yet.',
}

function lookup(table: Record<string, string>, error: unknown, fallback: string): string {
  if (!error) return fallback
  if (typeof error === 'string') return table[error] ?? (error.length < 120 ? error : fallback)
  const e = error as { code?: string; message?: string; status?: number }
  if (e.code && table[e.code]) return table[e.code]
  if (e.message) {
    const key = Object.keys(table).find((k) => e.message!.toLowerCase().includes(k.toLowerCase().replace(/_/g, ' ')))
    if (key) return table[key]
    if (e.message.length < 140) return e.message
  }
  return fallback
}

export const signInErrorMessage = (error: unknown): string => lookup(SIGN_IN, error, 'Could not sign in. Try again.')
export const signUpErrorMessage = (error: unknown): string => lookup(SIGN_UP, error, 'Could not create your account. Try again.')
