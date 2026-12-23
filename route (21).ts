import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { acceptFriend, listFriends, removeFriendship, sendFriendRequest } from '@/lib/social/friends'
import { resolveUserId } from '@/lib/social/players'

export const dynamic = 'force-dynamic'

export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    return listFriends(user.id)
  })
}

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    const action = typeof body.action === 'string' ? body.action : ''
    const targetId =
      typeof body.userId === 'string' && body.userId
        ? body.userId
        : typeof body.handle === 'string'
          ? await resolveUserId(body.handle.trim())
          : null
    if (!targetId) throw new FintechError(404, 'Player not found.', 'not_found')

    if (action === 'request') return { state: await sendFriendRequest(user.id, targetId) }
    if (action === 'accept') return { state: await acceptFriend(user.id, targetId) }
    if (action === 'decline' || action === 'remove' || action === 'cancel') return { state: await removeFriendship(user.id, targetId) }
    throw new FintechError(400, 'Unknown friend action.', 'invalid_input')
  })
}
