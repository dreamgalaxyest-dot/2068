import { getMatchView } from '@/lib/arena/matches'
import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  return respond(async () => {
    const view = await getMatchView((await params).matchId)
    if (!view) throw new FintechError(404, 'Match not found.', 'match_not_found')
    return view
  })
}
