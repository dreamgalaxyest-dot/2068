import { createSquad } from '@/lib/arena/squads'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    return createSquad(user, {
      name: body.name,
      platform: body.platform,
      gamertag: body.gamertag,
      invites: body.invites,
    })
  }, { status: 201 })
}
