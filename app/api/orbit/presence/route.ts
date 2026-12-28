import { getSessionUser } from '@/lib/session'
import { respond } from '@/lib/fintech/http'
import { FintechError } from '@/lib/fintech/errors'
import { getOnlineStatus, touchOrbitPresence } from '@/lib/social/orbit'

export const dynamic = 'force-dynamic'

/** Online status for a list of player ids (`?ids=a,b,c`), used by the Orbit friends list. */
export async function GET(request: Request) {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    const ids = (new URL(request.url).searchParams.get('ids') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0 && id.length <= 128)
      .slice(0, 100)
    return { online: await getOnlineStatus(ids) }
  })
}

/** Orbit presence heartbeat: keeps the caller's online dot lit in chats, groups and friends. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    const body = (await request.json().catch(() => ({}))) as { threadId?: unknown }
    const threadId = typeof body.threadId === 'string' ? body.threadId : undefined
    await touchOrbitPresence(user.id, threadId)
    return { ok: true }
  })
}
