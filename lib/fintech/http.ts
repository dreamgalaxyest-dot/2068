import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { FintechError } from '@/lib/fintech/errors'
import type { ArenaUser } from '@/lib/fintech/profiles'
import { FAN_MODE_MESSAGE, getAccess, MEMBERSHIP_REQUIRED_MESSAGE } from '@/lib/access'
import { getSessionUser, HttpError, isAdmin } from '@/lib/session'

export type RouteUser = ArenaUser & { email: string; admin: boolean }

export async function requireArenaUser(): Promise<RouteUser> {
  const user = await getSessionUser()
  if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
  return { id: user.id, name: user.name, email: user.email, admin: isAdmin(user) }
}

/**
 * Signed in AND allowed to compete. Fan Mode and expired free-trial users are rejected, so the matchmaking
 * queue, challenges, going live and payouts stay closed to them even if the UI is bypassed.
 */
export async function requireCompetitiveUser(): Promise<RouteUser> {
  const session = await getSessionUser()
  if (!session) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
  const access = await getAccess(session)
  if (!access.allowed) {
    const fan = access.reason === 'fan_mode'
    throw new FintechError(fan ? 403 : 402, fan ? FAN_MODE_MESSAGE : MEMBERSHIP_REQUIRED_MESSAGE, fan ? 'fan_mode' : 'membership_required')
  }
  return { id: session.id, name: session.name, email: session.email, admin: isAdmin(session) }
}

export async function requireAdmin(): Promise<RouteUser> {
  const user = await requireArenaUser()
  if (!user.admin) throw new FintechError(403, 'Admin access required.', 'forbidden')
  return user
}

export function secretMatches(provided: string | null | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false
  // Hashing first gives both sides equal length, so neither the comparison time nor an early return leaks the secret's length.
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(provided), digest(expected))
}

/** Accepts the secret as `Authorization: Bearer <secret>` or the named header. */
export function headerSecret(request: Request, headerName: string): string | null {
  const bearer = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  return bearer ?? request.headers.get(headerName)
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new FintechError(400, 'Send a JSON object.', 'invalid_input')
  return body as Record<string, unknown>
}

/** Wraps a route handler so domain errors become JSON responses with the right status. */
export async function respond<T>(run: () => Promise<T>, init?: { status?: number }): Promise<Response> {
  try {
    return Response.json(await run(), { status: init?.status ?? 200, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof FintechError) return Response.json({ error: error.message, code: error.code }, { status: error.status })
    if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status })
    console.error('[api] unexpected error', error)
    // Postgres 42P01 = undefined_table: the code is deployed but a SQL migration has not been applied yet.
    if ((error as { code?: string } | null)?.code === '42P01') {
      return Response.json(
        { error: 'This feature is not ready yet. The database setup is incomplete.', code: 'schema_outdated' },
        { status: 503 },
      )
    }
    return Response.json({ error: 'Something went wrong.' }, { status: 500 })
  }
}
