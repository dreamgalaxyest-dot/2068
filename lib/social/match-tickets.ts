import 'server-only'
import { pool } from '@/lib/db'
import type { MatchTicketData } from '@/components/matches/DGMatchTicket'
import {
  escrowStake,
  isLockedInStone,
  lockInStone,
  pgQ,
  refundTicketCore,
  settleTicketCore,
  type Q,
} from '@/lib/social/ticket-escrow'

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

export class TicketLockedError extends Error {
  constructor() {
    super('This ticket is locked in stone. It cannot be edited, re-staked or cancelled until the match result is recorded.')
    this.name = 'TicketLockedError'
  }
}

export class InsufficientStakeError extends Error {
  constructor(readonly stakeCb: number) {
    super(`You need at least ${stakeCb.toLocaleString('en-US')} CB to cover this ticket's stake.`)
    this.name = 'InsufficientStakeError'
  }
}

/** Runs `work` in one database transaction so stake holds, pairing and the lock commit or roll back together. */
async function inTransaction<T>(work: (q: Q) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(pgQ(client))
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/**
 * Creates the ticket for a match and immediately holds the host's stake in escrow. When both competitors are
 * already known (a scheduled duel), both stakes are held and the ticket is locked in stone straight away.
 * A repeat call is a no-op.
 */
export async function createMatchTicket(ticket: NewMatchTicket): Promise<void> {
  const wager = Math.max(0, Math.floor(ticket.wagerCb ?? 0))
  await inTransaction(async (q) => {
    const inserted = await q(
      `INSERT INTO match_tickets
         (match_id, game_title, match_type, platform, player1_id, player2_id, wager_cloutbucks, scheduled_for, is_promoted, promo_share_slug)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (match_id) DO NOTHING RETURNING id`,
      [
        ticket.matchId,
        ticket.gameTitle?.trim() || 'Open challenge',
        ticket.matchType ?? '',
        ticket.platform ?? '',
        ticket.player1Id,
        ticket.player2Id ?? null,
        wager,
        ticket.scheduledFor ?? null,
        ticket.isPromoted ?? false,
        ticket.promoShareSlug ?? null,
      ],
    )
    if (!inserted.rows[0]) return
    const players = [ticket.player1Id, ticket.player2Id].filter((id): id is string => Boolean(id)).sort()
    for (const id of players) await escrowStake(q, ticket.matchId, id, wager)
    await lockInStone(q, ticket.matchId)
  })
}

/** Throws unless the wallet can cover this ticket's stake. Read-only pre-check run before a lobby state change. */
export async function assertCanCoverStake(matchId: string, userId: string): Promise<void> {
  const { rows } = await pool.query(
    `SELECT t.wager_cloutbucks::int AS stake, COALESCE(w.cloutbucks_balance, 0)::float8 AS balance
       FROM match_tickets t LEFT JOIN wallets w ON w.user_id = $2
      WHERE t.match_id = $1 LIMIT 1`,
    [matchId, userId],
  )
  const row = rows[0] as { stake: number; balance: number } | undefined
  if (row && row.stake > 0 && row.balance < row.stake) throw new InsufficientStakeError(row.stake)
}

export async function isMatchTicketLocked(matchId: string): Promise<boolean> {
  const { rows } = await pool.query(`SELECT 1 FROM match_tickets WHERE match_id = $1 AND locked_in_stone_at IS NOT NULL LIMIT 1`, [matchId])
  return rows.length > 0
}

/** Keeps the ticket in sync when the host saves the game and format. A ticket locked in stone rejects every edit. */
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
  const res = await pool.query(
    `UPDATE match_tickets SET ${sets.join(', ')} WHERE match_id = $1 AND locked_in_stone_at IS NULL`,
    values,
  )
  if (res.rowCount === 0 && (await isMatchTicketLocked(matchId))) throw new TicketLockedError()
}

/** Shows a challenger on an open ticket as soon as they pick a side. Not final: nothing is staked or locked yet. */
export async function setMatchTicketOpponent(matchId: string, player2Id: string): Promise<void> {
  await pool.query(
    `UPDATE match_tickets SET player2_id = $2
      WHERE match_id = $1 AND locked_in_stone_at IS NULL AND (player2_id IS NULL OR player2_id <> $2)`,
    [matchId, player2Id],
  )
}

export async function clearMatchTicketOpponent(matchId: string, player2Id: string): Promise<void> {
  await pool.query(
    `UPDATE match_tickets SET player2_id = NULL WHERE match_id = $1 AND player2_id = $2 AND locked_in_stone_at IS NULL`,
    [matchId, player2Id],
  )
}

/**
 * Both sides are confirmed: records the opponent, holds both stakes in escrow (the host's is already held) and
 * locks the ticket in stone. Idempotent, and a no-op once locked.
 */
export async function confirmMatchTicketOpponent(matchId: string, player2Id: string): Promise<void> {
  await inTransaction(async (q) => {
    const found = await q(
      `SELECT player1_id, status, wager_cloutbucks::int AS wager, locked_in_stone_at FROM match_tickets WHERE match_id = $1 FOR UPDATE`,
      [matchId],
    )
    const ticket = found.rows[0]
    if (!ticket || ticket.locked_in_stone_at || ticket.status !== 'locked') return
    await q(`UPDATE match_tickets SET player2_id = $2 WHERE match_id = $1`, [matchId, player2Id])
    const wager = Number(ticket.wager ?? 0)
    for (const id of [String(ticket.player1_id), player2Id].sort()) await escrowStake(q, matchId, id, wager)
    await lockInStone(q, matchId)
  })
}

/** Returns every held stake when a lobby is closed before the ticket was locked in stone. */
export async function cancelOpenMatchTicket(matchId: string): Promise<void> {
  await inTransaction(async (q) => {
    await q(`SELECT 1 FROM match_tickets WHERE match_id = $1 FOR UPDATE`, [matchId])
    if (await isLockedInStone(q, matchId)) throw new TicketLockedError()
    await refundTicketCore(q, matchId)
    await q(`UPDATE match_tickets SET status = 'refunded', settled_at = now() WHERE match_id = $1 AND status = 'locked'`, [matchId])
  })
}

/**
 * Staff-only: returns every held stake after an admin cancels a match, including a ticket locked in stone.
 * Players can never reach this; it exists so staff cancellations never strand escrowed CB. Safe to repeat.
 */
export async function refundMatchTicketForStaff(matchId: string): Promise<void> {
  await inTransaction(async (q) => {
    await refundTicketCore(q, matchId)
  })
}

/**
 * Completes a locked ticket: pays the escrowed pot to the winner, awards +100 SR to the winner and +25 SR to
 * the loser, and marks the ticket settled. Safe to call more than once.
 */
export async function settleMatchTicket(matchId: string, winnerId: string): Promise<void> {
  await inTransaction((q) => settleTicketCore(q, matchId, winnerId))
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
       t.locked_at AS created_at, t.settled_at, t.locked_in_stone_at, t.winner_id, t.is_promoted, t.promo_share_slug,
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
