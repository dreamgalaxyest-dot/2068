import { joinQueue, leaveQueue, queueStatus } from '@/lib/arena/matchmaking'
import { readJson, requireArenaUser, requireCompetitiveUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await readJson(request)
    return joinQueue(user, { ...body, mode: body.mode, genre: body.genre, platform: body.platform })
  })
}

export async function GET() {
  return respond(async () => queueStatus((await requireArenaUser()).id))
}

export async function DELETE() {
  return respond(async () => leaveQueue((await requireArenaUser()).id))
}
