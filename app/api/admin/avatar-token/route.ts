import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'
import { requireStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

const HEYGEN_TOKEN_URL = 'https://api.heygen.com/v1/streaming.create_token'

/**
 * Issues a one-time HeyGen streaming token for the Alien AI avatar. The API key stays on the server (HEYGEN_API_KEY);
 * only the short-lived token reaches the browser. Super staff only.
 */
export async function POST() {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    await requireStaffRole(user, 'super')

    const apiKey = process.env.HEYGEN_API_KEY?.trim()
    if (!apiKey) throw new FintechError(503, 'HeyGen is not configured: set HEYGEN_API_KEY on the server.', 'not_configured')
    const avatarId = process.env.HEYGEN_AVATAR_ID?.trim()
    if (!avatarId) throw new FintechError(503, 'Set HEYGEN_AVATAR_ID on the server to choose the Alien AI avatar.', 'not_configured')

    const res = await fetch(HEYGEN_TOKEN_URL, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
      cache: 'no-store',
    })
    const data = (await res.json().catch(() => null)) as { data?: { token?: string }; message?: string } | null
    const token = data?.data?.token
    if (!res.ok || !token) {
      throw new FintechError(502, `HeyGen did not issue a token${data?.message ? `: ${data.message}` : ''}.`, 'heygen_error')
    }

    return { token, avatarId }
  })
}
