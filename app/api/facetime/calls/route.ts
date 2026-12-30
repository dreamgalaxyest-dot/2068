import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { isCallKind } from '@/lib/social/facetime-rules'
import { listFriendCallHistory, startFriendCall } from '@/lib/social/facetime'

export const dynamic = 'force-dynamic'

/** Friend FaceTime call history for the signed-in user. */
export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    return { history: await listFriendCallHistory(user.id) }
  })
}

/** Starts a one-to-one video or voice call to an accepted friend. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    if (body.action !== 'start') throw new FintechError(400, 'Unknown call action.', 'invalid_input')
    const calleeId = typeof body.calleeId === 'string' ? body.calleeId : ''
    const kind = isCallKind(body.kind) ? body.kind : 'video'
    if (!calleeId) throw new FintechError(400, 'Pick a friend to call.', 'invalid_input')
    const call = await startFriendCall(user.id, calleeId, kind)
    return { call }
  })
}
