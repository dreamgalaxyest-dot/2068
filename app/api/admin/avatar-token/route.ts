import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'
import { requireStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

const LIVEAVATAR_TOKEN_URL = 'https://api.liveavatar.com/v1/sessions/token'

/**
 * Issues a one-time LiveAvatar session token for the Alien AI avatar. LiveAvatar replaces the retired HeyGen
 * Streaming (Interactive Avatar) API. The API key stays on the server (LIVEAVATAR_API_KEY); only the short-lived
 * session token reaches the browser. Super staff only.
 */
export async function POST() {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    await requireStaffRole(user, 'super')

    const apiKey = process.env.LIVEAVATAR_API_KEY?.trim()
    if (!apiKey) throw new FintechError(503, 'LiveAvatar is not configured: set LIVEAVATAR_API_KEY on the server.', 'not_configured')
    const avatarId = process.env.LIVEAVATAR_AVATAR_ID?.trim()
    if (!avatarId) throw new FintechError(503, 'Set LIVEAVATAR_AVATAR_ID on the server to choose the Alien AI avatar.', 'not_configured')

    const res = await fetch(LIVEAVATAR_TOKEN_URL, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'FULL', avatar_id: avatarId }),
      cache: 'no-store',
    })
    const data = (await res.json().catch(() => null)) as
      | { data?: { session_token?: string }; message?: string; detail?: unknown }
      | null
    const sessionToken = data?.data?.session_token
    if (!res.ok || !sessionToken) {
      throw new FintechError(502, `LiveAvatar did not issue a session token${data?.message ? `: ${data.message}` : ''}.`, 'liveavatar_error')
    }

    return { sessionToken, avatarId }
  })
}
