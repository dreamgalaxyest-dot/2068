import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { requireAdmin, respond } from '@/lib/fintech/http'
import { pgQ, refundTicketCore } from '@/lib/social/ticket-escrow'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Admin-only ticket removal that works on a ticket in any state. Any CloutBucks still held in escrow are
 * refunded to the players in the same transaction, so deleting never orphans or destroys funds. The ticket's
 * schedule slot is freed too.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ ticketId: string }> }) {
  return respond(async () => {
    await requireAdmin()
    const { ticketId } = await params
    if (!UUID.test(ticketId)) throw new FintechError(400, 'Invalid ticket id.', 'invalid_input')

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const found = await client.query<{ match_id: string | null }>(
        'SELECT match_id FROM match_tickets WHERE id = $1 FOR UPDATE',
        [ticketId],
      )
      if (!found.rows[0]) throw new FintechError(404, 'Ticket not found.', 'not_found')
      const matchId = found.rows[0].match_id
      let refundedCb = 0
      if (matchId) {
        refundedCb = await refundTicketCore(pgQ(client), matchId)
        await client.query('DELETE FROM match_schedule_slots WHERE match_id = $1', [matchId])
      }
      await client.query('DELETE FROM match_tickets WHERE id = $1', [ticketId])
      await client.query('COMMIT')
      return { ok: true, refundedCb }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  })
}
