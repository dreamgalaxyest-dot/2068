import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { createSquad, listThreads, openDm } from '@/lib/social/orbit'

export const dynamic = 'force-dynamic'

export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    return { threads: await listThreads(user.id) }
  })
}

/** `{ friendId }` opens (or creates) a 1-on-1 thread; `{ name, memberIds }` creates a Squad Orbit. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    if (typeof body.friendId === 'string') return { threadId: await openDm(user.id, body.friendId) }
    if (typeof body.name === 'string' && Array.isArray(body.memberIds)) {
      const ids = body.memberIds.filter((x): x is string => typeof x === 'string').slice(0, 20)
      return { threadId: await createSquad(user.id, body.name, ids, body.kind === 'group' ? 'group' : 'squad') }
    }
    throw new FintechError(400, 'Choose a friend or name a Squad Orbit.', 'invalid_input')
  }, { status: 201 })
}
