import { joinMatch as joinArenaMatch, getMatchView } from '@/lib/arena/matches'
import { acceptChallenge, getLobbyMatch } from '@/lib/lobby'
import { joinMatch as joinScheduledMatch, getScheduledMatch } from '@/lib/scheduled-matches'
import { requireCompetitiveUser, respond } from '@/lib/fintech/http'
import { FintechError } from '@/lib/fintech/errors'

export const dynamic = 'force-dynamic'

/**
 * Accept Match: the signed-in challenger locks into an open match. Dispatches by match kind:
 * - arena match UUID: joinMatch escrows the CloutBucks wager and adds the opponent participant;
 * - open Go Live lobby (autoMatches doc): acceptChallenge locks the opponent slot and sets the ticket;
 * - scheduled crowdfund match: joinMatch takes an open player slot.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await request.json().catch(() => ({}))
    const matchId = typeof body?.matchId === 'string' ? body.matchId.trim() : ''
    if (!matchId) throw new FintechError(400, 'matchId is required.', 'invalid_input')

    const sessionUser = { id: user.id, name: user.name, email: user.email ?? '', emailVerified: true }

    const lobby = await getLobbyMatch(matchId).catch(() => null)
    if (lobby) {
      const match = await acceptChallenge(sessionUser, matchId)
      return { matchId, kind: 'lobby', status: match.status, href: `/matches/${matchId}` }
    }

    const arena = await getMatchView(matchId).catch(() => null)
    if (arena) {
      const input = {
        platform: typeof body?.platform === 'string' && body.platform ? body.platform : undefined,
        crossplay: body?.crossplay === true,
        squadId: body?.squadId,
      }
      const joined = await joinArenaMatch({ id: user.id, name: user.name, email: user.email }, matchId, input)
      return { matchId, kind: 'arena', joined: joined.joined, href: `/matches/${matchId}` }
    }

    const scheduled = await getScheduledMatch(matchId).catch(() => null)
    if (scheduled) {
      await joinScheduledMatch(sessionUser, matchId)
      return { matchId, kind: 'scheduled', href: `/matches/${matchId}` }
    }

    throw new FintechError(404, 'This match is no longer open.', 'match_not_found')
  })
}
