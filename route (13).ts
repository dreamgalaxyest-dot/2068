import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { convertToCloutbucks } from '@/lib/fintech/wallet'

export const dynamic = 'force-dynamic'

/** Converts wallet dollars into CloutBucks at the 2x rate. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    return convertToCloutbucks(user, body.amount)
  })
}
