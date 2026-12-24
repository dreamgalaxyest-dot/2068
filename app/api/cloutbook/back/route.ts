import { backMatch } from '@/lib/fintech/backing'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    return backMatch(user, {
      matchId: typeof body.matchId === 'string' ? body.matchId : '',
      amount: body.amount,
      backedUserId: typeof body.backedUserId === 'string' ? body.backedUserId : undefined,
      idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
    })
  })
}
