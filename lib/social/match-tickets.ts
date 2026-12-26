import 'server-only'
import { pool } from '@/lib/db'
import type { MatchTicketData } from '@/components/matches/DGMatchTicket'

export type NewMatchTicket = {
  matchId: string
  player1Id: string
  player2Id?: string | null
  gameTitle?: string
  matchType?: string
  platform?: string
  wagerCb?: number
  scheduledFor?: string | null
  isPromoted?: boolean
  promoShareSlug?: string | null
}

/** Creates the ticket for a match. Pairing and scheduling both call this; a repeat is a no-op. */
export async function createMatchTicket(ticket: NewMatchTicket): Promise<void> {
  await pool.query(
    `INSERT INTO match_tickets
       (match_id, game_title, match_type, platform, player1_id, player2_id, wager_cloutbucks, scheduled_for, is_promoted, promo_share_slug)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (match_id) DO NOTHING`,
    [
      ticket.matchId,
      ticket.gameTitle?.trim() || 'Open challenge',
      ticket.matchType ?? '',
      ticket.platform ?? '',
      ticket.player1Id,
      ticket.player2Id ?? null,
      Math.max(0, Math.floor(ticket.wagerCb ?? 0)),
      ticket.scheduledFor ?? null,
      ticket.isPromoted ?? false,
      ticket.promoShareSlug ?? null,
    ],
  )
}

/** Keeps the ticket in sync when the host saves the game and format in the lobby. */
export async function updateMatchTicketSetup(
  matchId: string,
  setup: { gameTitle?: string; matchType?: string },
): Promise<void> {
  const values: unknown[] = [matchId]
  const sets: string[] = []
  if (setup.gameTitle !== undefined && setup.gameTitle.trim()) {
    values.push(setup.gameTitle.trim())
    sets.push(`game_title = $${values.length}`)
  }
  if (setup.matchType !== undefined) {
    values.push(setup.matchType)
    sets.push(`match_type = $${values.length}`)
  }
  if (!sets.length) return
  await pool.query(`UPDATE match_tickets SET ${sets.join(', ')} WHERE match_id = $1`, values)
}

/**
 * Records the challenger on an open ticket. Open-lobby visitors are written as soon as they pick a side,
 * then cleared again if the host rejects them or they leave.
 */
export async function setMatchTicketOpponent(matchId: string, player2Id: string): Promise<void> {
  await pool.query(
    `UPDATE match_tickets SET player2_id = $2 WHERE match_id = $1 AND (player2_id IS NULL OR player2_id <> $2)`,
    [matchId, player2Id],
  )
}

export async function clearMatchTicketOpponent(matchId: string, player2Id: string): Promise<void> {
  await pool.query(`UPDATE match_tickets SET player2_id = NULL WHERE match_id = $1 AND player2_id = $2`, [
    matchId,
    player2Id,
  ])
}

/**
 * Marks a no-wager ticket settled so the vault shows the winner. Tickets that escrowed CloutBucks keep
 * their locked state here because their payout runs through the wager settlement path.
 */
export async function settleMatchTicket(matchId: string, winnerId: string): Promise<void> {
  await pool.query(
    `UPDATE match_tickets
        SET status = 'settled', settled_at = now(), winner_id = $2
      WHERE match_id = $1 AND status = 'locked' AND wager_cloutbucks = 0`,
    [matchId, winnerId],
  )
}

export async function getMatchTicket(matchId: string): Promise<MatchTicketData | null> {
  const { rows } = await pool.query('SELECT * FROM match_tickets_view WHERE match_id = $1 LIMIT 1', [matchId])
  return (rows[0] as MatchTicketData | undefined) ?? null
}
