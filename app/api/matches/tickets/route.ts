import { pool } from '@/lib/db'
import { getSessionUser, isAdmin } from '@/lib/session'
import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

const STATUSES = new Set(['open', 'locked_in_escrow', 'settled'])

/**
 * Ticket board and vault. With no filters it lists the public board. `mine=1` or `userId` for the signed-in
 * user limits results to that user's tickets; `result=won|lost` and `game` filter a user's settled history.
 * userId is only honored when it matches the signed-in user, so one account cannot read another's vault.
 *
 * Reads the match_tickets base table with profile joins instead of relying only on match_tickets_view, so a
 * stale view can never break the board. `status=open` returns every ticket still waiting for an opponent.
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
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    const admin = isAdmin(user)
    const wantsMine = searchParams.get('mine') === '1' || userIdParam !== null
    if (userIdParam && userIdParam !== user.id && !admin) {
      throw new FintechError(403, 'You can only view your own tickets.', 'forbidden')
    }
    // Tickets are visible only to the players on them, plus admins who see every ticket.
    if (wantsMine || !admin) {
      values.push(userIdParam ?? user.id)
      where.push(`(t.player1_id = $${values.length} OR t.player2_id = $${values.length})`)
    }
    if (status === 'open') {
      where.push(`t.player2_id IS NULL AND t.status IN ('locked', 'locked_in_escrow')`)
    } else if (status === 'settled') {
      where.push(`t.status IN ('settled', 'refunded')`)
    } else if (status === 'locked_in_escrow') {
      where.push(`t.status IN ('locked', 'locked_in_escrow')`)
    }
    if (game) {
      values.push(game)
      where.push(`t.game_title = $${values.length}`)
    }
    if (result && (result === 'won' || result === 'lost')) {
      if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
      values.push(user.id)
      where.push(result === 'won' ? `t.winner_id = $${values.length}` : `t.winner_id IS NOT NULL AND t.winner_id <> $${values.length}`)
    }

    const sql = `
      WITH ticket_stats AS (
        SELECT
          t.*,
          (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = t.player1_id)::int AS p1_wins,
          (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> t.player1_id AND (l.player1_id = t.player1_id OR l.player2_id = t.player1_id))::int AS p1_losses,
          (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = t.player2_id)::int AS p2_wins,
          (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> t.player2_id AND (l.player1_id = t.player2_id OR l.player2_id = t.player2_id))::int AS p2_losses
        FROM match_tickets t
      ),
      rows AS (
        SELECT
          t.id::text AS id,
          t.match_id AS match_id,
          'DG-' || upper(left(t.id::text, 8)) AS ticket_code,
          t.game_title AS game_title,
          t.platform AS platform,
          t.match_type AS match_type,
          t.wager_cloutbucks::int AS wager_cb,
          CASE WHEN t.status = 'locked' THEN 'locked_in_escrow' ELSE t.status END AS status,
          COALESCE(t.scheduled_for, t.locked_at::date)::text AS scheduled_date,
          t.locked_at AS created_at,
          t.settled_at AS settled_at,
          t.locked_in_stone_at AS locked_in_stone_at,
          t.winner_id AS winner_id,
          t.is_promoted AS is_promoted,
          t.promo_share_slug AS promo_share_slug,
          t.player1_id AS player1_id,
          COALESCE(NULLIF(p1.username, ''), 'player') AS player1_gamertag,
          COALESCE(NULLIF(p1.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p1.city, ''), NULLIF(p1.state, ''))), '')) AS player1_hometown,
          p1.avatar_url AS player1_avatar,
          COALESCE(p1.skill_rating, 500) AS player1_sr,
          COALESCE(p1.backer_rating, 500) AS player1_br,
          COALESCE(p1.rank_tier, 'Beggar') AS player1_tier,
          (t.p1_wins::text || '-' || t.p1_losses::text) AS player1_record,
          NULL::int AS player1_score,
          t.player2_id AS player2_id,
          CASE WHEN t.player2_id IS NULL THEN NULL ELSE COALESCE(NULLIF(p2.username, ''), 'player') END AS player2_gamertag,
          COALESCE(NULLIF(p2.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p2.city, ''), NULLIF(p2.state, ''))), '')) AS player2_hometown,
          p2.avatar_url AS player2_avatar,
          p2.skill_rating AS player2_sr,
          p2.backer_rating AS player2_br,
          p2.rank_tier AS player2_tier,
          CASE WHEN t.player2_id IS NULL THEN NULL ELSE (t.p2_wins::text || '-' || t.p2_losses::text) END AS player2_record,
          NULL::int AS player2_score,
          CASE
            WHEN t.player2_id IS NULL THEN 'OPEN'
            WHEN COALESCE(p1.skill_rating, 500) > COALESCE(p2.skill_rating, 500) THEN 'FAVORITE'
            WHEN COALESCE(p1.skill_rating, 500) < COALESCE(p2.skill_rating, 500) THEN 'UNDERDOG'
            ELSE 'TIE'
          END AS player1_odds_tag,
          CASE
            WHEN t.player2_id IS NULL THEN 'OPEN'
            WHEN COALESCE(p2.skill_rating, 500) > COALESCE(p1.skill_rating, 500) THEN 'FAVORITE'
            WHEN COALESCE(p2.skill_rating, 500) < COALESCE(p1.skill_rating, 500) THEN 'UNDERDOG'
            ELSE 'TIE'
          END AS player2_odds_tag
        FROM ticket_stats t
        LEFT JOIN user_profiles p1 ON p1.user_id = t.player1_id
        LEFT JOIN user_profiles p2 ON p2.user_id = t.player2_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      )
      SELECT * FROM rows ORDER BY created_at DESC NULLS LAST LIMIT 100`
    try {
      const { rows } = await pool.query(sql, values)
      return { tickets: rows, isAdmin: admin }
    } catch (error) {
      console.error('[match-tickets] board query failed', error)
      throw error
    }
  })
}
