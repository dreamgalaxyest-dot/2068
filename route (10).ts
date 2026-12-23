import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { convertPointsToCloutbucks } from '@/lib/fintech/points-convert'

export const dynamic = 'force-dynamic'

/** Spends the signed-in player's SR and BR points for CloutBucks at 2x. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    return convertPointsToCloutbucks(user, { sr: body.sr, br: body.br, requestId: body.requestId })
  })
}
