import { pool } from '@/lib/db'
import { getSessionUser } from '@/lib/session'
import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

const STATUSES = new Set(['open', 'locked_in_escrow', 'settled'])

/**
 * Ticket board and vault. With no filters it lists the public board. `mine=1` or `userId` for the signed-in
 * user limits results to that user's tickets; `result=won|lost` and `game` filter a user's settled history.
 * userId is only honored when it matches the signed-in user, so one account cannot read another's vault.
 */
export async function GET(request: Request) {
  return respond(async () => {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const game = searchParams.get('game')
    const result = searchParams.get('result')
    const userIdParam = searchParams.get('userId')

    if (status && !STATUSES.has(status)) throw new FintechError(400, 'Unknown ticket status.', 'invalid_input')

    const values: unknown[] = []
    const where: string[] = []

    const user = await getSessionUser()
    const wantsMine = searchParams.get('mine') === '1' || userIdParam !== null
    if (wantsMine) {
      if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
      if (userIdParam && userIdParam !== user.id) throw new FintechError(403, 'You can only view your own tickets.', 'forbidden')
      values.push(user.id)
      where.push(`(player1_id = $${values.length} OR player2_id = $${values.length})`)
    }
    if (status) {
      if (status === 'open') {
        where.push(`status = 'locked_in_escrow'`)
      } else {
        values.push(status)
        where.push(`status = $${values.length}`)
      }
    }
    if (game) {
      values.push(game)
      where.push(`game_title = $${values.length}`)
    }
    if (result && (result === 'won' || result === 'lost')) {
      if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
      values.push(user.id)
      where.push(result === 'won' ? `winner_id = $${values.length}` : `winner_id IS NOT NULL AND winner_id <> $${values.length}`)
    }

    const sql = `SELECT * FROM public.match_tickets_view ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 100`
    const { rows } = await pool.query(sql, values)
    return { tickets: rows }
  })
}
