import { createStreamSession, getStreamStatus } from '@/lib/arena/streams'
import { FintechError } from '@/lib/fintech/errors'
import { requireCompetitiveUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

/** Go Live Studio: returns broadcaster ingest URLs (WHIP / RTMP) and the FLV / HLS playback URLs. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await request.json().catch(() => ({}))
    return createStreamSession(user, { matchId: body?.matchId }, { admin: user.admin })
  })
}

/** Public playback lookup (`?key=`); never returns ingest credentials. */
export async function GET(request: Request) {
  return respond(async () => {
    const key = new URL(request.url).searchParams.get('key') ?? ''
    const status = await getStreamStatus(key)
    if (!status) throw new FintechError(404, 'Stream not found.', 'stream_not_found')
    return status
  })
}
