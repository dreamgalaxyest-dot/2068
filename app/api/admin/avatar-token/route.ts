import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'
import { requireStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

const LIVEAVATAR_TOKEN_URL = 'https://api.liveavatar.com/v1/sessions/token'

function env(...names: string[]) {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return undefined
}

/**
 * Issues a short-lived LiveAvatar session token for the Alien AI avatar. The API key stays on the server
 * (LIVEAVATAR_API_KEY, falling back to HEYGEN_API_KEY); only the session token reaches the browser. Super staff only.
 *
 * The session runs in FULL mode but the browser keeps the microphone muted and only calls repeat(), so every
 * spoken line is Alien AI's own reply rather than LiveAvatar's built-in agent.
 */
export async function POST() {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    await requireStaffRole(user, 'super')

    const apiKey = env('LIVEAVATAR_API_KEY', 'HEYGEN_API_KEY')
    if (!apiKey) throw new FintechError(503, 'LiveAvatar is not configured: set LIVEAVATAR_API_KEY on the server.', 'not_configured')
    const avatarId = env('LIVEAVATAR_AVATAR_ID', 'HEYGEN_AVATAR_ID')
    if (!avatarId) throw new FintechError(503, 'Set LIVEAVATAR_AVATAR_ID on the server to choose the Alien AI avatar.', 'not_configured')

    const voiceId = env('LIVEAVATAR_VOICE_ID')
    const contextId = env('LIVEAVATAR_CONTEXT_ID')
    const sandbox = env('LIVEAVATAR_SANDBOX') === 'true'

    const res = await fetch(LIVEAVATAR_TOKEN_URL, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'FULL',
        avatar_id: avatarId,
        is_sandbox: sandbox,
        avatar_persona: {
          language: 'en',
          ...(voiceId ? { voice_id: voiceId } : {}),
          ...(contextId ? { context_id: contextId } : {}),
        },
      }),
      cache: 'no-store',
    })

    const data = (await res.json().catch(() => null)) as {
      data?: { session_token?: string }
      message?: string
      detail?: { msg?: string }[] | string
    } | null
    const sessionToken = data?.data?.session_token
    if (!res.ok || !sessionToken) {
      const reason =
        data?.message || (typeof data?.detail === 'string' ? data.detail : data?.detail?.[0]?.msg) || `status ${res.status}`
      throw new FintechError(502, `LiveAvatar did not issue a session token: ${reason}.`, 'liveavatar_error')
    }

    return { token: sessionToken }
  })
}
