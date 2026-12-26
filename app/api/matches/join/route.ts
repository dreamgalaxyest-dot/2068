import { joinMatch } from '@/lib/arena/matches'
import { requireCompetitiveUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

/**
 * Accept Match: the signed-in challenger locks into an open ticket. joinMatch escrows the CloutBucks wager
 * from both sides in one transaction and moves the ticket to locked_in_escrow.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await request.json().catch(() => ({}))
    const matchId = typeof body?.matchId === 'string' ? body.matchId : ''
    return joinMatch(user, matchId, body ?? {})
  })
}
