import 'server-only'
import { headers } from 'next/headers'
import { getAuth, isAuthConfigured } from '@/lib/auth'
import { pool } from '@/lib/db'
import type { MatchRow } from '@/lib/db/schema'

export type SessionUser = { id: string; name: string; email: string; emailVerified: boolean }

export async function getSessionUser(): Promise<SessionUser | null> {
  // Accounts are optional until DATABASE_URL and BETTER_AUTH_SECRET are configured; never crash pages
  // that merely check for a signed-in viewer in that state.
  if (!isAuthConfigured()) return null
  const session = await getAuth()
    .api.getSession({ headers: await headers() })
    .catch((error) => {
      console.warn('[session] could not read session', error instanceof Error ? error.message : error)
      return null
    })
  if (!session?.user) return null
  // One active session per account: a session that is no longer the newest was superseded by a login elsewhere.
  const newest = await pool
    .query<{ id: string }>('SELECT id FROM session WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 1', [session.user.id])
    .catch(() => null)
  const newestId = newest?.rows[0]?.id
  if (newestId && newestId !== session.session.id) {
    await pool.query('DELETE FROM session WHERE id = $1', [session.session.id]).catch(() => undefined)
    return null
  }
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    emailVerified: session.user.emailVerified === true,
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw new HttpError(401, 'Sign in required')
  return user
}

/**
 * Tournament admins are listed in ADMIN_EMAILS and must have a verified email, so registering
 * an admin address without owning the mailbox grants nothing. During local development every
 * signed-in user is treated as an admin so seeded matches (which have no bound
 * user ids) can be streamed and concluded.
 */
export function isAdmin(user: SessionUser | null): boolean {
  if (!user) return false
  if (process.env.NODE_ENV === 'development') return true
  if (!user.emailVerified) return false
  return isAdminEmail(user.email)
}

/** True when the address is listed in ADMIN_EMAILS, regardless of verification. Use it to protect admin accounts, never to grant access. */
export function isAdminEmail(email: string): boolean {
  const admins = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return admins.includes(email.toLowerCase())
}

export function participantSlot(user: SessionUser | null, match: MatchRow): 'A' | 'B' | null {
  if (!user) return null
  if (match.playerAUserId === user.id) return 'A'
  if (match.playerBUserId === user.id) return 'B'
  return null
}

export function canActOnMatch(user: SessionUser | null, match: MatchRow): boolean {
  return participantSlot(user, match) !== null || isAdmin(user)
}

export function errorResponse(error: unknown) {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status })
  }
  console.error('[api] unexpected error', error)
  return Response.json({ error: 'Something went wrong' }, { status: 500 })
}
