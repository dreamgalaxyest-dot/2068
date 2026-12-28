import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import {
  actOnCall,
  collectCallSignals,
  getThreadCall,
  isThreadId,
  postCallSignal,
  startCall,
  updateCallMedia,
  type OrbitCallSignal,
} from '@/lib/social/orbit'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ threadId: string }> }

/**
 * Call state for one Orbit thread. `?callId=&after=` returns signals addressed to the caller since `after`
 * so the call mesh can exchange offers, answers and candidates over short polling.
 */
export async function GET(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const { threadId } = await params
    if (!isThreadId(threadId)) throw new FintechError(404, 'Thread not found.', 'not_found')
    const url = new URL(request.url)
    const callId = url.searchParams.get('callId') ?? ''
    const after = Number(url.searchParams.get('after') ?? 0)
    const call = await getThreadCall(threadId, user.id)
    const signals: OrbitCallSignal[] =
      call && callId && call.id === callId ? await collectCallSignals(callId, user.id, Number.isFinite(after) && after > 0 ? after : 0) : []
    return { call, signals }
  })
}

export async function POST(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const { threadId } = await params
    if (!isThreadId(threadId)) throw new FintechError(404, 'Thread not found.', 'not_found')
    const body = await readJson(request)
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'start') {
      const started = await startCall(threadId, user.id)
      const call = await getThreadCall(threadId, user.id)
      return { callId: started.callId, call }
    }
    const callId = typeof body.callId === 'string' ? body.callId : ''
    if (!callId) throw new FintechError(400, 'Missing call id.', 'invalid_input')

    if (action === 'accept' || action === 'decline' || action === 'leave' || action === 'end') {
      const result = await actOnCall(callId, user.id, action)
      return { ...result, callId }
    }
    if (action === 'media') {
      await updateCallMedia(callId, user.id, {
        micOn: typeof body.micOn === 'boolean' ? body.micOn : undefined,
        cameraOn: typeof body.cameraOn === 'boolean' ? body.cameraOn : undefined,
      })
      return { ok: true }
    }
    if (action === 'signal') {
      const to = typeof body.to === 'string' ? body.to : ''
      const type = body.type === 'offer' || body.type === 'answer' || body.type === 'ice' ? body.type : null
      if (!to || !type) throw new FintechError(400, 'Invalid signal.', 'invalid_input')
      const sent = await postCallSignal(threadId, user.id, { callId, to, type, payload: body.payload })
      return { ok: true, id: sent.id }
    }
    throw new FintechError(400, 'Unknown call action.', 'invalid_input')
  })
}
