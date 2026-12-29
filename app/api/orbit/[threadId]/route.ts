import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { getThreadMessages, heartbeatOrbitLive, postMessage, removeThread, setOrbitLive } from '@/lib/social/orbit'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ threadId: string }> }

export async function GET(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
    return getThreadMessages((await params).threadId, user.id, Number.isFinite(after) && after > 0 ? after : 0)
  })
}

export async function DELETE(_request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    return removeThread((await params).threadId, user.id)
  })
}

export async function POST(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const { threadId } = await params
    const body = await readJson(request)
    if (body.action === 'live-start') await setOrbitLive(threadId, user.id, true)
    else if (body.action === 'live-end') await setOrbitLive(threadId, user.id, false)
    else if (body.action === 'live-heartbeat') await heartbeatOrbitLive(threadId, user.id)
    else if (body.action === 'invite') await postMessage(threadId, user.id, 'sent a match invite. Open Matchmaking to join.', 'invite')
    else if (typeof body.body === 'string') await postMessage(threadId, user.id, body.body)
    else throw new FintechError(400, 'Nothing to send.', 'invalid_input')
    return { ok: true }
  })
}
