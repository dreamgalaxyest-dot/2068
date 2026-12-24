import { joinMatch } from '@/lib/arena/matches'
import { requireCompetitiveUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await request.json().catch(() => ({}))
    return joinMatch(user, (await params).matchId, body ?? {})
  })
}
