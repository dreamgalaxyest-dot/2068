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

/**
 * Reads one ticket with its real gamertags, records and FAVORITE/UNDERDOG tags. Joins the base tables directly
 * so a missing or stale match_tickets_view can never hide a ticket.
 */
export async function getMatchTicket(matchId: string): Promise<MatchTicketData | null> {
  const { rows } = await pool.query(
    `WITH t AS (
       SELECT mt.*,
         (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = mt.player1_id)::int AS p1_wins,
         (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> mt.player1_id AND (l.player1_id = mt.player1_id OR l.player2_id = mt.player1_id))::int AS p1_losses,
         (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = mt.player2_id)::int AS p2_wins,
         (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> mt.player2_id AND (l.player1_id = mt.player2_id OR l.player2_id = mt.player2_id))::int AS p2_losses
       FROM match_tickets mt WHERE mt.match_id = $1 LIMIT 1
     )
     SELECT
       t.id::text AS id, t.match_id, 'DG-' || upper(left(t.id::text, 8)) AS ticket_code,
       t.game_title, t.platform, t.match_type, t.wager_cloutbucks::int AS wager_cb,
       CASE WHEN t.status = 'locked' THEN 'locked_in_escrow' ELSE t.status END AS status,
       COALESCE(t.scheduled_for, t.locked_at::date)::text AS scheduled_date,
       t.locked_at AS created_at, t.settled_at, t.winner_id, t.is_promoted, t.promo_share_slug,
       t.player1_id, COALESCE(NULLIF(p1.username, ''), 'player') AS player1_gamertag,
       COALESCE(NULLIF(p1.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p1.city, ''), NULLIF(p1.state, ''))), '')) AS player1_hometown,
       p1.avatar_url AS player1_avatar, COALESCE(p1.skill_rating, 500) AS player1_sr, COALESCE(p1.backer_rating, 500) AS player1_br,
       COALESCE(p1.rank_tier, 'Beggar') AS player1_tier, (t.p1_wins::text || '-' || t.p1_losses::text) AS player1_record,
       NULL::int AS player1_score,
       t.player2_id, CASE WHEN t.player2_id IS NULL THEN NULL ELSE COALESCE(NULLIF(p2.username, ''), 'player') END AS player2_gamertag,
       COALESCE(NULLIF(p2.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p2.city, ''), NULLIF(p2.state, ''))), '')) AS player2_hometown,
       p2.avatar_url AS player2_avatar, p2.skill_rating AS player2_sr, p2.backer_rating AS player2_br, p2.rank_tier AS player2_tier,
       CASE WHEN t.player2_id IS NULL THEN NULL ELSE (t.p2_wins::text || '-' || t.p2_losses::text) END AS player2_record,
       NULL::int AS player2_score,
       CASE WHEN t.player2_id IS NULL THEN 'OPEN' WHEN COALESCE(p1.skill_rating, 500) > COALESCE(p2.skill_rating, 500) THEN 'FAVORITE' WHEN COALESCE(p1.skill_rating, 500) < COALESCE(p2.skill_rating, 500) THEN 'UNDERDOG' ELSE 'TIE' END AS player1_odds_tag,
       CASE WHEN t.player2_id IS NULL THEN 'OPEN' WHEN COALESCE(p2.skill_rating, 500) > COALESCE(p1.skill_rating, 500) THEN 'FAVORITE' WHEN COALESCE(p2.skill_rating, 500) < COALESCE(p1.skill_rating, 500) THEN 'UNDERDOG' ELSE 'TIE' END AS player2_odds_tag
     FROM t
     LEFT JOIN user_profiles p1 ON p1.user_id = t.player1_id
     LEFT JOIN user_profiles p2 ON p2.user_id = t.player2_id`,
    [matchId],
  )
  return (rows[0] as MatchTicketData | undefined) ?? null
}
