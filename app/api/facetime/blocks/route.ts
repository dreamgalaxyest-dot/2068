import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { blockPlayer, listBlockedPlayers, unblockPlayer } from '@/lib/social/facetime'

export const dynamic = 'force-dynamic'

export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    return { blocked: await listBlockedPlayers(user.id) }
  })
}

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    const targetId = typeof body.userId === 'string' ? body.userId : ''
    if (body.action === 'block') await blockPlayer(user.id, targetId)
    else if (body.action === 'unblock') await unblockPlayer(user.id, targetId)
    else throw new FintechError(400, 'Unknown block action.', 'invalid_input')
    return { blocked: await listBlockedPlayers(user.id) }
  })
}
