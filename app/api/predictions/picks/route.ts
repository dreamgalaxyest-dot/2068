import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { placePredictionPick } from '@/lib/predictions/engine'

export const dynamic = 'force-dynamic'

/** Places one prediction pick (free 0 CB up to earned CloutBucks). Locked at the live cutoff or FINAL. */
export async function POST(request: Request) {
  return respond(
    async () => {
      const user = await requireArenaUser()
      const body = await readJson(request)
      return placePredictionPick(user, { gameId: body.gameId, side: body.side, stakeCb: body.stakeCb })
    },
    { status: 201 },
  )
}
