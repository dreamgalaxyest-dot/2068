import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { requireAdmin, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Admin-only ticket removal. A ticket that still holds staked CloutBucks in escrow cannot be deleted, so
 * funds are never orphaned: settle or refund it first.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  return respond(async () => {
    await requireAdmin()
    const { ticketId } = await params
    if (!UUID.test(ticketId)) throw new FintechError(400, 'Invalid ticket id.', 'invalid_input')

    const { rows } = await pool.query<{ status: string; wager_cloutbucks: string | number | null }>(
      'SELECT status, wager_cloutbucks FROM match_tickets WHERE id = $1',
      [ticketId],
    )
    const ticket = rows[0]
    if (!ticket) throw new FintechError(404, 'Ticket not found.', 'not_found')

    const holdsEscrow = ['locked', 'locked_in_escrow', 'verifying', 'disputed'].includes(ticket.status) && Number(ticket.wager_cloutbucks ?? 0) > 0
    if (holdsEscrow) {
      throw new FintechError(409, 'This ticket still holds staked CloutBucks. Settle or refund it before deleting.', 'escrow_held')
    }

    await pool.query('DELETE FROM match_tickets WHERE id = $1', [ticketId])
    return { ok: true }
  })
}
