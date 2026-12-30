import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import type { CallAction, SignalType } from '@/lib/social/facetime-rules'
import {
  actOnFriendCall,
  getFriendCallForUser,
  postFriendCallSignal,
  updateFriendCallMedia,
} from '@/lib/social/facetime'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ callId: string }> }

const ACTIONS: CallAction[] = ['accept', 'decline', 'cancel', 'end', 'fail', 'connect']

/** One call: state plus queued WebRTC signals for the caller. `?after=` is the last signal id seen. */
export async function GET(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const { callId } = await params
    const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
    return getFriendCallForUser(callId, user.id, Number.isFinite(after) && after > 0 ? after : 0)
  })
}

/** Call actions: accept, decline, cancel, end, fail, connect, media flags, and WebRTC signaling. */
export async function POST(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const { callId } = await params
    const body = await readJson(request)
    const action = typeof body.action === 'string' ? body.action : ''

    if (ACTIONS.includes(action as CallAction)) {
      const call = await actOnFriendCall(callId, user.id, action as CallAction)
      return { call }
    }
    if (action === 'media') {
      await updateFriendCallMedia(callId, user.id, {
        micOn: typeof body.micOn === 'boolean' ? body.micOn : undefined,
        cameraOn: typeof body.cameraOn === 'boolean' ? body.cameraOn : undefined,
      })
      return { ok: true }
    }
    if (action === 'signal') {
      const type = body.type as SignalType
      if (type !== 'offer' && type !== 'answer' && type !== 'ice') {
        throw new FintechError(400, 'Invalid signal.', 'invalid_input')
      }
      const sent = await postFriendCallSignal(callId, user.id, { type, payload: body.payload })
      return { ok: true, id: sent.id }
    }
    throw new FintechError(400, 'Unknown call action.', 'invalid_input')
  })
}
