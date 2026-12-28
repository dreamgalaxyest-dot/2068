import 'server-only'
import { and, desc, eq, gt, or } from 'drizzle-orm'
import { db, pool } from '@/lib/db'
import { matches, playerStats, user } from '@/lib/db/schema'
import { isStoreConfigured, store } from '@/lib/db/doc-store'
import { tierForRating, type LeaderboardEntry, type MatchResult } from '@/lib/data'
import { getProfiles } from '@/lib/profiles'
import { getPointTotalsMany } from '@/lib/points'
import { totalPoints } from '@/lib/progression'

export type PlayerSummary = {
  sr: number
  wins: number
  losses: number
  matchesPlayed: number
  /** Global position by skill rating, or null until the player has a verified result. */
  position: number | null
}

export async function getPlayerSummary(userId: string): Promise<PlayerSummary> {
  const [row] = await db.select().from(playerStats).where(eq(playerStats.userId, userId))
  if (!row) return { sr: 1500, wins: 0, losses: 0, matchesPlayed: 0, position: null }
  let position: number | null = null
  if (row.matchesPlayed > 0) {
    const ahead = await db
      .select({ id: playerStats.userId })
      .from(playerStats)
      .where(and(gt(playerStats.matchesPlayed, 0), gt(playerStats.sr, row.sr)))
    position = ahead.length + 1
  }
  return { sr: row.sr, wins: row.wins, losses: row.losses, matchesPlayed: row.matchesPlayed, position }
}

/**
 * Top players ladder. Every registered player is eligible: rows come from user_profiles (created on signup) and
 * from the `users` document store, then each player's SR/BR point totals decide the order. Players without any
 * points yet fall back to their arena skill + backer rating so new accounts still show on the ladder.
 */
export async function getLeaderboard(limit = 10): Promise<LeaderboardEntry[]> {
  try {
    type PlayerRow = { userId: string; tag: string; region: string; fallback: number }
    const players = new Map<string, PlayerRow>()

    try {
      const { rows } = await pool.query<{ user_id: string; username: string | null; name: string | null; town: string | null; sr: number | null; br: number | null }>(
        `SELECT p.user_id, p.username, u.name,
                COALESCE(NULLIF(p.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p.city, ''), NULLIF(p.state, ''))), '')) AS town,
                p.skill_rating AS sr, p.backer_rating AS br
           FROM user_profiles p
           LEFT JOIN "user" u ON u.id = p.user_id
          LIMIT 500`,
      )
      for (const r of rows) {
        players.set(String(r.user_id), {
          userId: String(r.user_id),
          tag: (r.username || r.name || 'player').trim(),
          region: r.town ?? '',
          fallback: Number(r.sr ?? 500) + Number(r.br ?? 500),
        })
      }
    } catch (error) {
      console.error('[stats] leaderboard profile query failed', error)
    }

    if (isStoreConfigured()) {
      try {
        const snap = await store().collection('users').limit(500).get()
        for (const doc of snap.docs) {
          if (players.has(doc.id)) continue
          const d = doc.data()
          if (d?.deleted === true) continue
          const tag = String(d?.tag || d?.displayName || '').trim()
          if (!tag) continue
          players.set(doc.id, {
            userId: doc.id,
            tag,
            region: String(d?.region ?? ''),
            fallback: 0,
          })
        }
      } catch (error) {
        console.error('[stats] leaderboard user docs failed', error)
      }
    }

    const ids = [...players.keys()]
    if (!ids.length) return []
    const points = await getPointTotalsMany(ids)

    let statsRows: { userId: string; sr: number }[] = []
    try {
      statsRows = await db
        .select({ userId: playerStats.userId, sr: playerStats.sr })
        .from(playerStats)
    } catch {
      statsRows = []
    }
    const skillByUser = new Map(statsRows.map((r) => [r.userId, r.sr]))

    return ids
      .map((userId) => {
        const p = players.get(userId)!
        const totals = points.get(userId)
        const fromPoints = totalPoints(totals?.srPoints ?? 0, totals?.brPoints ?? 0)
        const rating = fromPoints > 0 ? fromPoints : Math.max(p.fallback, skillByUser.get(userId) ?? 0)
        return {
          userId,
          tag: p.tag,
          region: p.region,
          rating,
          rank: tierForRating(rating),
        }
      })
      .sort((a, b) => b.rating - a.rating || a.tag.localeCompare(b.tag))
      .slice(0, Math.max(1, limit))
  } catch (error) {
    console.error('[stats] leaderboard failed', error)
    return []
  }
}

export type MatchHistoryEntry = {
  userId: string
  matchId: string
  source: 'lobby' | 'arena' | 'scheduled' | 'bracket'
  opponentId?: string | null
  opponentName: string
  gameTitle: string
  result: 'W' | 'L' | 'D'
  score: string
  scoreFor?: number | null
  scoreAgainst?: number | null
  srDelta?: number
  brDelta?: number
  cbDelta?: number
  playedAt?: Date
}

/**
 * Writes completed match results into `match_history`. The unique index on (user_id, match_id, source) makes
 * repeats safe: a later verify call updates the result and deltas instead of creating a duplicate row.
 */
export async function recordMatchHistory(entries: MatchHistoryEntry[]): Promise<void> {
  if (!entries.length) return
  try {
    for (const e of entries) {
      await pool.query(
        `INSERT INTO match_history
           (user_id, match_id, source, opponent_id, opponent_name, game_title, result, score, score_for, score_against, sr_delta, br_delta, cb_delta, played_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (user_id, match_id, source) DO UPDATE SET
           opponent_id = EXCLUDED.opponent_id,
           opponent_name = EXCLUDED.opponent_name,
           game_title = EXCLUDED.game_title,
           result = EXCLUDED.result,
           score = EXCLUDED.score,
           score_for = EXCLUDED.score_for,
           score_against = EXCLUDED.score_against,
           sr_delta = EXCLUDED.sr_delta,
           br_delta = EXCLUDED.br_delta,
           cb_delta = EXCLUDED.cb_delta`,
        [
          e.userId,
          e.matchId,
          e.source,
          e.opponentId ?? null,
          e.opponentName ?? '',
          e.gameTitle ?? '',
          e.result,
          e.score ?? '',
          e.scoreFor ?? null,
          e.scoreAgainst ?? null,
          Math.round(e.srDelta ?? 0),
          Math.round(e.brDelta ?? 0),
          Math.round(e.cbDelta ?? 0),
          e.playedAt ?? new Date(),
        ],
      )
    }
  } catch (error) {
    // Missing table (migration 017 not applied yet) must never break match flow.
    console.error('[stats] match history write failed', error)
  }
}

function historyRowToResult(row: {
  match_id: string
  opponent_name: string | null
  game_title: string | null
  result: string
  score: string | null
  sr_delta: number | null
  played_at: Date | string | null
}): MatchResult {
  const result: MatchResult['result'] = row.result === 'W' ? 'W' : row.result === 'L' ? 'L' : ('D' as MatchResult['result'])
  const sr = Number(row.sr_delta ?? 0)
  return {
    id: row.match_id,
    opponent: row.opponent_name?.trim() || 'Opponent',
    label: row.game_title?.trim() || 'Match',
    result,
    score: row.score?.trim() || '—',
    ratingChange: sr !== 0 ? sr : undefined,
    playedAt: row.played_at
      ? new Date(row.played_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : 'Recently',
  }
}

export async function getRecentMatches(userId: string, limit = 10): Promise<MatchResult[]> {
  const results: MatchResult[] = []
  const seen = new Set<string>()
  const add = (key: string, value: MatchResult) => {
    if (seen.has(key)) return
    seen.add(key)
    results.push(value)
  }

  // 1. Recorded history (lobby results, verified results, concluded bracket matches).
  try {
    const { rows } = await pool.query(
      `SELECT match_id, opponent_name, game_title, result, score, sr_delta, played_at
         FROM match_history WHERE user_id = $1 ORDER BY played_at DESC LIMIT $2`,
      [userId, limit],
    )
    for (const row of rows) add(`m:${row.match_id}`, historyRowToResult(row))
  } catch (error) {
    // Table may not exist before migration 017; fall through to derived sources.
    const code = (error as { code?: string }).code
    if (code !== '42P01') console.error('[stats] recent history failed', error)
  }

  // 2. Settled arena match tickets not yet in history (covers settlement through the arena settlement engine).
  try {
    const { rows } = await pool.query<{
      match_id: string
      game_title: string
      winner_id: string | null
      wager: number
      settled_at: Date | null
      opponent_name: string | null
    }>(
      `SELECT t.match_id, t.game_title, t.winner_id, t.wager_cloutbucks::int AS wager, COALESCE(t.settled_at, t.locked_at) AS settled_at,
              CASE WHEN t.player1_id = $1 THEN p2.username ELSE p1.username END AS opponent_name
         FROM match_tickets t
         LEFT JOIN user_profiles p1 ON p1.user_id = t.player1_id
         LEFT JOIN user_profiles p2 ON p2.user_id = t.player2_id
        WHERE t.status = 'settled' AND (t.player1_id = $1 OR t.player2_id = $1)
        ORDER BY COALESCE(t.settled_at, t.locked_at) DESC LIMIT $2`,
      [userId, limit],
    )
    for (const row of rows) {
      if (seen.has(`m:${row.match_id}`)) continue
      const won = row.winner_id === userId
      const wager = Number(row.wager ?? 0)
      add(`m:${row.match_id}`, {
        id: row.match_id,
        opponent: row.opponent_name?.trim() || 'Opponent',
        label: row.game_title?.trim() || 'Match',
        result: won ? 'W' : 'L',
        score: won ? 'Win' : 'Loss',
        ratingChange: won ? Math.max(1, wager) * 2 : wager > 0 ? -wager : undefined,
        playedAt: row.settled_at
          ? new Date(row.settled_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : 'Recently',
      })
    }
  } catch (error) {
    console.error('[stats] recent tickets failed', error)
  }

  // 3. Older bracket results.
  try {
    const rows = await db
      .select()
      .from(matches)
      .where(and(eq(matches.status, 'complete'), or(eq(matches.playerAUserId, userId), eq(matches.playerBUserId, userId))))
      .orderBy(desc(matches.endedAt))
      .limit(limit)
    for (const m of rows) {
      if (seen.has(`m:${m.id}`)) continue
      const slot = m.playerAUserId === userId ? 'A' : 'B'
      if (!m.winnerSlot) continue
      const mine = slot === 'A' ? m.scoreA : m.scoreB
      const theirs = slot === 'A' ? m.scoreB : m.scoreA
      const opponent = (slot === 'A' ? m.playerBName : m.playerAName) ?? 'Opponent'
      const verification = m.verification as { ratingChange?: Record<string, unknown> } | null
      const change = verification?.ratingChange?.[slot]
      add(`m:${m.id}`, {
        id: m.id,
        opponent,
        label: m.label,
        result: m.winnerSlot === slot ? 'W' : 'L',
        score: `${mine ?? 0}–${theirs ?? 0}`,
        ratingChange: typeof change === 'number' ? change : undefined,
        playedAt: (m.endedAt ?? m.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      })
    }
  } catch (error) {
    console.error('[stats] recent bracket matches failed', error)
  }

  return results
    .sort((a, b) => 0)
    .slice(0, limit)
}

/** Records every participant's outcome after an arena match settles (status = 'settled'). Idempotent. */
export async function recordArenaResultHistory(matchId: string, srDelta = 25, brDelta = 5): Promise<void> {
  try {
    const matchRes = await pool.query<{ winner_side: 'A' | 'B' | null; winner_id: string | null; game_title: string | null; genre: string; mode: string; status: string }>(
      `SELECT winner_side, winner_id, game_title, genre, mode, status FROM arena_matches WHERE id = $1 LIMIT 1`,
      [matchId],
    )
    const match = matchRes.rows[0]
    if (!match || match.status !== 'settled' || !match.winner_side) return
    const parts = await pool.query<{ user_id: string; side: 'A' | 'B'; username: string | null; name: string | null }>(
      `SELECT p.user_id, p.side, pr.username, u.name
         FROM arena_match_participants p
         LEFT JOIN user_profiles pr ON pr.user_id = p.user_id
         LEFT JOIN "user" u ON u.id = p.user_id
        WHERE p.match_id = $1`,
      [matchId],
    )
    const ticket = await pool.query<{ wager: number }>(`SELECT wager_cloutbucks::int AS wager FROM match_tickets WHERE match_id = $1 LIMIT 1`, [matchId])
    const wager = Number(ticket.rows[0]?.wager ?? 0)
    const tagOf = (p: { user_id: string; username: string | null; name: string | null }) =>
      (p.username || p.name || 'Player').trim()
    const title = (match.game_title ?? '').trim() || `${match.genre.replace(/_/g, ' ')} · ${match.mode === 'team' ? 'Team' : match.mode === 'solo' ? 'Solo Run' : '1v1 Duel'}`
    const entries: MatchHistoryEntry[] = parts.rows.map((p) => {
      const opponents = parts.rows.filter((o) => o.side !== p.side).map(tagOf)
      const won = p.side === match.winner_side
      return {
        userId: p.user_id,
        matchId,
        source: 'arena' as const,
        opponentId: parts.rows.find((o) => o.side !== p.side)?.user_id ?? null,
        opponentName: opponents.join(' & ') || 'Opponent',
        gameTitle: title,
        result: won ? 'W' : 'L',
        score: won ? 'Win' : 'Loss',
        srDelta: won ? srDelta : 0,
        brDelta,
        cbDelta: wager > 0 ? (won ? wager * 2 : -wager) : 0,
      }
    })
    if (parts.rows.length === 1) {
      // Solo run: record against the course, not a phantom opponent.
      const p = parts.rows[0]
      entries[0] = { ...entries[0], result: 'W', opponentName: 'Solo Run', score: 'Completed', srDelta, brDelta: brDelta }
    }
    await recordMatchHistory(entries)
  } catch (error) {
    console.error('[stats] arena history record failed', error)
  }
}

/** Records a concluded bracket match for both players. Idempotent. */
export async function recordBracketResultHistory(
  matchId: string,
  result: { winnerSlot: 'A' | 'B' | null; scoreA: number; scoreB: number; ratingA?: number; ratingB?: number },
): Promise<void> {
  try {
    const res = await pool.query<{
      label: string
      game: string | null
      player_a_user_id: string | null
      player_a_name: string | null
      player_b_user_id: string | null
      player_b_name: string | null
    }>(
      `SELECT label, game, "playerAUserId" AS player_a_user_id, "playerAName" AS player_a_name,
              "playerBUserId" AS player_b_user_id, "playerBName" AS player_b_name
         FROM matches WHERE id = $1 LIMIT 1`,
      [matchId],
    )
    const m = res.rows[0]
    if (!m) return
    const entries: MatchHistoryEntry[] = []
    const sides = [
      { slot: 'A' as const, userId: m.player_a_user_id, name: m.player_a_name ?? 'Player', opponentId: m.player_b_user_id, opponentName: m.player_b_name ?? 'Opponent', forScore: result.scoreA, against: result.scoreB, delta: result.ratingA ?? 0 },
      { slot: 'B' as const, userId: m.player_b_user_id, name: m.player_b_name ?? 'Player', opponentId: m.player_a_user_id, opponentName: m.player_a_name ?? 'Opponent', forScore: result.scoreB, against: result.scoreA, delta: result.ratingB ?? 0 },
    ]
    for (const s of sides) {
      if (!s.userId) continue
      const outcome: 'W' | 'L' | 'D' = !result.winnerSlot ? 'D' : s.slot === result.winnerSlot ? 'W' : 'L'
      entries.push({
        userId: s.userId,
        matchId,
        source: 'bracket',
        opponentId: s.opponentId,
        opponentName: s.opponentName,
        gameTitle: m.game?.trim() || m.label,
        result: outcome,
        score: `${s.forScore}–${s.against}`,
        scoreFor: s.forScore,
        scoreAgainst: s.against,
        srDelta: outcome === 'W' ? Math.abs(s.delta) : 0,
        brDelta: 0,
        cbDelta: 0,
      })
    }
    await recordMatchHistory(entries)
  } catch (error) {
    console.error('[stats] bracket history record failed', error)
  }
}

/** Records the result of a completed lobby/auto match for every admitted player. Safe to call repeatedly. */
export async function recordLobbyResultHistory(input: {
  matchId: string
  gameTitle: string
  winnerSide: 'A' | 'B' | null
  scoreA: number | null
  scoreB: number | null
  members: { id: string; name: string; side: 'A' | 'B' | null; state: string }[]
  srDelta?: number
  brDelta?: number
}): Promise<void> {
  const admitted = input.members.filter((m) => m.state === 'admitted' && m.side)
  if (admitted.length < 2 && admitted.length === 0) return
  const entries: MatchHistoryEntry[] = []
  for (const me of admitted) {
    const opponent = admitted.find((m) => m.side !== me.side)
    if (!opponent) continue
    const result: 'W' | 'L' | 'D' = !input.winnerSide ? 'D' : me.side === input.winnerSide ? 'W' : 'L'
    const scoreFor = me.side === 'A' ? input.scoreA : input.scoreB
    const scoreAgainst = me.side === 'A' ? input.scoreB : input.scoreA
    entries.push({
      userId: me.id,
      matchId: input.matchId,
      source: 'lobby',
      opponentId: opponent.id,
      opponentName: opponent.name,
      gameTitle: input.gameTitle,
      result,
      score: input.scoreA !== null && input.scoreB !== null ? `${input.scoreA}–${input.scoreB}` : result === 'W' ? 'Win' : result === 'L' ? 'Loss' : 'Draw',
      scoreFor,
      scoreAgainst,
      srDelta: result === 'W' ? (input.srDelta ?? 0) : 0,
      brDelta: input.brDelta ?? 0,
      cbDelta: 0,
    })
  }
  await recordMatchHistory(entries)
}
