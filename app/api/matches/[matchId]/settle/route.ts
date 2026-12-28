import { FintechError } from '@/lib/fintech/errors'
import { headerSecret, readJson, requireArenaUser, respond, secretMatches } from '@/lib/fintech/http'
import { forceSettle, refundMatch, submitResult } from '@/lib/fintech/settlement'
import { recordArenaResultHistory } from '@/lib/stats'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Settlement entry point.
 * - Participants: `{ winnerSide, proofUrl? }` reports a result; two agreeing reports settle automatically.
 * - Admins or the automated verifier (MATCH_VERIFICATION_SECRET): the same body decides the outcome directly,
 *   or `{ action: "refund", reason }` cancels the match and returns every backing.
 */
export async function POST(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  return respond(async () => {
    const { matchId } = await params
    const body = await readJson(request)

    const verifier = secretMatches(headerSecret(request, 'x-verification-secret'), process.env.MATCH_VERIFICATION_SECRET)
    const user = verifier ? null : await requireArenaUser()
    const staff = verifier || user?.admin === true

    if (body.action === 'refund') {
      if (!staff) throw new FintechError(403, 'Admin access required.', 'forbidden')
      return refundMatch(matchId, typeof body.reason === 'string' ? body.reason.slice(0, 200) : 'cancelled by staff')
    }
    if (staff && body.force !== false) {
      const result = await forceSettle(matchId, {
        winnerSide: body.winnerSide,
        proofUrl: body.proofUrl,
        settledBy: verifier ? 'automated_verifier' : `admin:${user?.id}`,
      })
      await recordArenaResultHistory(matchId)
      return result
    }
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    const result = await submitResult(user.id, matchId, { winnerSide: body.winnerSide, proofUrl: body.proofUrl })
    if (result.settled) await recordArenaResultHistory(matchId)
    return result
  })
}
