import 'server-only'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { createNotifications, type NewNotification } from '@/lib/notifications'
import { officialTierName } from '@/lib/tiers'
import { ESPN_SPORTS, fetchEspnGames, isPastCutoff, type NormalizedGame } from '@/lib/predictions/espn'
import {
  MAX_PREDICTION_STAKE_CB,
  pickRewards,
  type DailyLeader,
  type PredictionGameStatus,
  type PredictionGameView,
  type PredictionPickView,
  type PredictionSide,
  type PredictionSport,
} from '@/lib/predictions/types'

export type { DailyLeader, PredictionGameView, PredictionPickView } from '@/lib/predictions/types'

type GameRow = {
  id: string
  sport: string
  league: string
  name: string
  away_team: string
  home_team: string
  away_logo: string | null
  home_logo: string | null
  away_score: number | null
  home_score: number | null
  status: string
  status_detail: string
  period: number | null
  clock: string | null
  start_time: Date
  locked: boolean
  winner_side: string | null
}

const GAME_ID = /^[A-Za-z0-9_-]{1,64}$/
const isSport = (value: string): value is PredictionSport => ESPN_SPORTS.some((s) => s.sport === value)
const sportConfig = (sport: string) => ESPN_SPORTS.find((s) => s.sport === sport) ?? ESPN_SPORTS[0]

let lastSyncAt = 0
let inFlight: Promise<{ games: number; settled: number; skipped?: boolean }> | null = null

/** Keeps a server instance from calling ESPN on every request. */
export async function maybeSyncScores(minIntervalMs = 60_000) {
  if (Date.now() - lastSyncAt < minIntervalMs) return { games: 0, settled: 0, skipped: true }
  return syncScores()
}

/** Pulls ESPN scoreboards, stores games, then auto-grades every finished game. */
export async function syncScores(): Promise<{ games: number; settled: number; skipped?: boolean }> {
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      const games = await fetchEspnGames()
      for (const game of games) await upsertGame(game)
      const settled = await settleFinishedGames()
      return { games: games.length, settled }
    } finally {
      // Also mark failed attempts, so a dead ESPN endpoint is not retried on every request.
      lastSyncAt = Date.now()
      inFlight = null
    }
  })()
  return inFlight
}

async function upsertGame(g: NormalizedGame) {
  await pool.query(
    `insert into prediction_games
       (id, sport, league, name, away_team, home_team, away_logo, home_logo, away_score, home_score,
        status, status_detail, period, clock, start_time, locked, winner_side, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())
     on conflict (id) do update set
       sport = excluded.sport, league = excluded.league, name = excluded.name,
       away_team = excluded.away_team, home_team = excluded.home_team,
       away_logo = excluded.away_logo, home_logo = excluded.home_logo,
       away_score = excluded.away_score, home_score = excluded.home_score,
       status = excluded.status, status_detail = excluded.status_detail,
       period = excluded.period, clock = excluded.clock, start_time = excluded.start_time,
       locked = prediction_games.locked or excluded.locked,
       winner_side = case when excluded.status = 'FINAL' and excluded.winner_side is not null
                          then excluded.winner_side else prediction_games.winner_side end,
       updated_at = now()`,
    [
      g.id,
      g.sport,
      g.league,
      g.name,
      g.awayTeam,
      g.homeTeam,
      g.awayLogo,
      g.homeLogo,
      g.awayScore,
      g.homeScore,
      g.status,
      g.statusDetail,
      g.period,
      g.clock,
      g.startTime,
      g.locked,
      g.winnerSide,
    ],
  )
}

/**
 * Zero-manual-grading settlement: every FINAL game marks all pending picks CORRECT or INCORRECT.
 * Correct picks get CloutBucks plus SR; wrong picks get 0 points (the stake was already taken at pick time).
 * A draw (no winning side) refunds the stake and awards nothing.
 */
export async function settleFinishedGames(): Promise<number> {
  const { rows: finished } = await pool.query<GameRow>(
    `select * from prediction_games where status = 'FINAL' and settled_at is null order by start_time asc limit 50`,
  )
  let settledCount = 0
  for (const game of finished) {
    const client = await pool.connect()
    const notices: NewNotification[] = []
    let committed = false
    try {
      await client.query('BEGIN')
      const locked = await client.query<GameRow>('select * from prediction_games where id = $1 and settled_at is null for update', [game.id])
      if (!locked.rows[0]) {
        await client.query('ROLLBACK')
        continue
      }
      const winner = locked.rows[0].winner_side === 'home' || locked.rows[0].winner_side === 'away' ? (locked.rows[0].winner_side as PredictionSide) : null
      const picks = await client.query<{ id: string; user_id: string; side: PredictionSide; stake_cb: number; sr_reward: number; cb_reward: number }>(
        `select id, user_id, side, stake_cb, sr_reward, cb_reward from prediction_picks where game_id = $1 and status = 'PENDING' for update`,
        [game.id],
      )
      const gameRow = locked.rows[0]
      const pickLink = '/predictions?tab=mine'
      for (const pick of picks.rows) {
        const correct = winner !== null && pick.side === winner
        const pickedTeam = pick.side === 'home' ? gameRow.home_team : gameRow.away_team
        const matchup = `${gameRow.away_team} at ${gameRow.home_team}`
        if (correct) {
          const cb = Math.max(0, Number(pick.cb_reward))
          const sr = Math.max(0, Number(pick.sr_reward))
          await client.query('insert into wallets (user_id) values ($1) on conflict do nothing', [pick.user_id])
          await client.query('select 1 from wallets where user_id = $1 for update', [pick.user_id])
          if (cb > 0) {
            await client.query('update wallets set cloutbucks_balance = cloutbucks_balance + $2, updated_at = now() where user_id = $1', [pick.user_id, cb])
            await client.query(
              `insert into cloutbucks_ledger (user_id, kind, delta, note) values ($1, 'prediction_win', $2, $3)`,
              [pick.user_id, cb * 100, `Correct prediction: ${locked.rows[0].away_team} at ${locked.rows[0].home_team}`],
            )
          }
          await client.query(
            `update prediction_picks set status = 'CORRECT', sr_awarded = $2, cb_awarded = $3, settled_at = now() where id = $1`,
            [pick.id, sr, cb],
          )
          await client.query(
            `insert into prediction_daily_sr (user_id, day, sr, wins, losses, updated_at)
             values ($1, (now() at time zone 'utc')::date, $2, 1, 0, now())
             on conflict (user_id, day) do update set sr = prediction_daily_sr.sr + excluded.sr, wins = prediction_daily_sr.wins + 1, updated_at = now()`,
            [pick.user_id, sr],
          )
          notices.push({
            userId: pick.user_id,
            type: 'prediction_result',
            title: `Prediction CORRECT: +${sr} SR · +${cb} CB`,
            message: `${matchup} — you picked ${pickedTeam}. +${sr} SR and +${cb} CloutBucks added.${stakeLine(pick.stake_cb)}`,
            link: pickLink,
          })
        } else {
          const stake = Math.max(0, Number(pick.stake_cb))
          if (winner === null && stake > 0) {
            // Draw: no official winner, so return the stake.
            await client.query('insert into wallets (user_id) values ($1) on conflict do nothing', [pick.user_id])
            await client.query('select 1 from wallets where user_id = $1 for update', [pick.user_id])
            await client.query('update wallets set cloutbucks_balance = cloutbucks_balance + $2, updated_at = now() where user_id = $1', [pick.user_id, stake])
            await client.query(
              `insert into cloutbucks_ledger (user_id, kind, delta, note) values ($1, 'prediction_refund', $2, $3)`,
              [pick.user_id, stake * 100, 'Draw - prediction stake refunded'],
            )
          }
          await client.query(`update prediction_picks set status = 'INCORRECT', sr_awarded = 0, cb_awarded = 0, settled_at = now() where id = $1`, [pick.id])
          await client.query(
            `insert into prediction_daily_sr (user_id, day, sr, wins, losses, updated_at)
             values ($1, (now() at time zone 'utc')::date, 0, 0, 1, now())
             on conflict (user_id, day) do update set losses = prediction_daily_sr.losses + 1, updated_at = now()`,
            [pick.user_id],
          )
          notices.push({
            userId: pick.user_id,
            type: 'prediction_result',
            title: 'Prediction INCORRECT: 0 points',
            message:
              winner === null
                ? `${matchup} — you picked ${pickedTeam}. The game ended in a draw: 0 SR and 0 CloutBucks.${stake > 0 ? ` Your ${stake.toLocaleString('en-US')} CB stake was refunded.` : ''}`
                : `${matchup} — you picked ${pickedTeam}. 0 SR and 0 CloutBucks.${stake > 0 ? ` Your ${stake.toLocaleString('en-US')} CB stake was deducted.` : ''}`,
            link: pickLink,
          })
        }
      }
      await client.query('update prediction_games set settled_at = now(), locked = true, updated_at = now() where id = $1', [game.id])
      await client.query('COMMIT')
      committed = true
      settledCount++
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      console.error('[predictions] settlement failed', game.id, error)
    } finally {
      client.release()
    }
    // Sent only after the COMMIT, so a rolled-back settlement never tells a user a false result.
    if (committed && notices.length) await createNotifications(notices)
  }
  return settledCount
}

function stakeLine(stakeCb: number): string {
  const stake = Math.max(0, Number(stakeCb) || 0)
  return stake > 0 ? ` Stake: ${stake.toLocaleString('en-US')} CB.` : ''
}

/** Stakes free earned CloutBucks (0 CB allowed) on a game winner before tip-off or during live play. */
export async function placePredictionPick(
  user: { id: string },
  input: { gameId?: unknown; side?: unknown; stakeCb?: unknown },
): Promise<PredictionPickView> {
  const gameId = typeof input.gameId === 'string' ? input.gameId.trim() : ''
  if (!GAME_ID.test(gameId)) throw new FintechError(400, 'Choose a game.', 'invalid_game')
  const side = input.side === 'home' || input.side === 'away' ? (input.side as PredictionSide) : null
  if (!side) throw new FintechError(400, 'Pick Team A or Team B.', 'invalid_side')
  const stakeRaw = input.stakeCb === undefined || input.stakeCb === null || input.stakeCb === '' ? 0 : Number(input.stakeCb)
  if (!Number.isInteger(stakeRaw) || stakeRaw < 0 || stakeRaw > MAX_PREDICTION_STAKE_CB) {
    throw new FintechError(400, `Stake must be a whole number of CloutBucks between 0 and ${MAX_PREDICTION_STAKE_CB.toLocaleString('en-US')}.`, 'invalid_stake')
  }
  const stake = stakeRaw

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const gameRes = await client.query<GameRow>('select * from prediction_games where id = $1 for update', [gameId])
    const game = gameRes.rows[0]
    if (!game) throw new FintechError(404, 'Game not found.', 'game_not_found')
    const cfg = sportConfig(game.sport)
    const status = game.status as PredictionGameStatus
    if (game.locked || isPastCutoff(cfg, status, game.period, game.clock)) {
      throw new FintechError(409, 'Picks are locked for this game. Submissions close at the live cutoff or FINAL.', 'picks_locked')
    }
    if (status !== 'PRE' && status !== 'IN_PROGRESS') throw new FintechError(409, 'Picks are locked for this game.', 'picks_locked')

    const pickType: 'pre' | 'live' = status === 'IN_PROGRESS' ? 'live' : 'pre'
    const { srReward, cbReward } = pickRewards(stake, pickType)

    await client.query('insert into wallets (user_id) values ($1) on conflict do nothing', [user.id])
    const wallet = await client.query<{ balance: string }>(
      'select cloutbucks_balance::float8::text as balance from wallets where user_id = $1 for update',
      [user.id],
    )
    const balance = Number(wallet.rows[0]?.balance ?? 0)
    if (stake > balance) {
      throw new FintechError(402, `Not enough CloutBucks. You have ${balance.toLocaleString('en-US')} CB and staked ${stake.toLocaleString('en-US')} CB.`, 'insufficient_cloutbucks')
    }

    const inserted = await client.query<{ id: string }>(
      `insert into prediction_picks (user_id, game_id, side, stake_cb, pick_type, sr_reward, cb_reward)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [user.id, gameId, side, stake, pickType, srReward, cbReward],
    )
    if (stake > 0) {
      await client.query('update wallets set cloutbucks_balance = cloutbucks_balance - $2, updated_at = now() where user_id = $1', [user.id, stake])
      await client.query(
        `insert into cloutbucks_ledger (user_id, kind, delta, note) values ($1, 'prediction_stake', $2, $3)`,
        [user.id, -stake * 100, `Prediction stake: ${game.away_team} at ${game.home_team}`],
      )
    }
    await client.query('COMMIT')

    const sideLabel = side === 'home' ? game.home_team : game.away_team
    return {
      id: inserted.rows[0].id,
      gameId,
      sport: (isSport(game.sport) ? game.sport : 'NBA') as PredictionSport,
      matchup: `${game.away_team} at ${game.home_team}`,
      side,
      sideLabel,
      stakeCb: stake,
      pickType,
      srReward,
      cbReward,
      status: 'PENDING',
      srAwarded: 0,
      cbAwarded: 0,
      createdAt: new Date().toISOString(),
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    if ((error as { code?: string } | null)?.code === '23505') {
      throw new FintechError(409, 'You already picked this game. One pick per game per player.', 'already_picked')
    }
    throw error
  } finally {
    client.release()
  }
}

export type SrBoardRange = 'daily' | 'weekly' | 'all'

/** SR leaderboard ranges. Daily resets at midnight UTC; weekly is the last 7 UTC days (today included); all is every day on record. */
export const SR_BOARD_RANGES: readonly { id: SrBoardRange; label: string }[] = [
  { id: 'daily', label: 'Today' },
  { id: 'weekly', label: 'Last 7 days' },
  { id: 'all', label: 'All-time' },
]

export function parseSrBoardRange(value: unknown): SrBoardRange {
  return value === 'weekly' || value === 'all' ? value : 'daily'
}

const SR_RANGE_WHERE: Record<SrBoardRange, string> = {
  daily: `d.day = (now() at time zone 'utc')::date`,
  weekly: `d.day > (now() at time zone 'utc')::date - 7 and d.day <= (now() at time zone 'utc')::date`,
  all: `d.day <= (now() at time zone 'utc')::date`,
}

/** Ranks predictors by SR earned in a date range, using the daily SR totals as the source. Never throws. */
export async function getSrLeaders(range: SrBoardRange = 'daily', limit = 50): Promise<DailyLeader[]> {
  try {
    const { rows } = await pool.query<{ user_id: string; tag: string | null; rank_tier: string | null; wins: number; losses: number; sr: number }>(
      `select d.user_id, coalesce(p.username, u.name, 'player') as tag, p.rank_tier,
              coalesce(sum(d.wins), 0)::int as wins, coalesce(sum(d.losses), 0)::int as losses, coalesce(sum(d.sr), 0)::int as sr
         from prediction_daily_sr d
         left join user_profiles p on p.user_id = d.user_id
         left join "user" u on u.id = d.user_id
        where ${SR_RANGE_WHERE[range]}
        group by d.user_id, p.username, u.name, p.rank_tier
       having coalesce(sum(d.sr), 0) > 0
        order by sr desc, wins desc, losses asc, max(d.updated_at) asc
        limit $1`,
      [limit],
    )
    return rows.map((r, i) => ({
      rank: i + 1,
      userId: r.user_id,
      tag: r.tag ?? 'player',
      tier: officialTierName(r.rank_tier),
      wins: Number(r.wins),
      losses: Number(r.losses),
      sr: Number(r.sr),
    }))
  } catch (error) {
    console.error('[predictions] SR leaders failed', range, error)
    return []
  }
}

export async function getDailyLeaders(limit = 10): Promise<DailyLeader[]> {
  return getSrLeaders('daily', limit)
}

/** The #1 daily predictor (with at least one win) gets the 24-hour DAILY CLOUT ORACLE chat badge. */
export async function getDailyOracleUserId(): Promise<string | null> {
  const top = (await getSrLeaders('daily', 1))[0]
  return top && top.sr > 0 ? top.userId : null
}

const HISTORY_PAGE_SIZE = 25
const HISTORY_STATUSES = ['all', 'PENDING', 'CORRECT', 'INCORRECT'] as const
export type HistoryStatus = (typeof HISTORY_STATUSES)[number]
export function parseHistoryStatus(value: unknown): HistoryStatus {
  return HISTORY_STATUSES.find((s) => s === value) ?? 'all'
}

export type PredictionHistoryItem = PredictionPickView & {
  day: string
  settledAt: string | null
  awayTeam: string
  homeTeam: string
  awayScore: number | null
  homeScore: number | null
  gameStatus: PredictionGameStatus
}

export type PredictionHistory = {
  items: PredictionHistoryItem[]
  total: number
  wins: number
  losses: number
  pending: number
  sr: number
  cbWon: number
  page: number
  pageCount: number
  status: HistoryStatus
}

/** All graded and pending picks for a user, newest first, with lifetime totals. */
export async function getPredictionHistory(userId: string, opts: { page?: number; status?: HistoryStatus } = {}): Promise<PredictionHistory> {
  const status = opts.status ?? 'all'
  const page = Math.max(1, Math.trunc(Number(opts.page) || 1))
  const empty: PredictionHistory = { items: [], total: 0, wins: 0, losses: 0, pending: 0, sr: 0, cbWon: 0, page: 1, pageCount: 1, status }
  try {
    // Count query reads prediction_picks only; the list query joins prediction_games, which also has a status column.
    const countStatus = status === 'all' ? '' : 'and status = $2'
    const listStatus = status === 'all' ? '' : 'and p.status = $2'
    const filterParams: unknown[] = status === 'all' ? [userId] : [userId, status]
    const [summaryRes, countRes] = await Promise.all([
      pool.query<{ total: number; wins: number; losses: number; pending: number; sr: number; cb: number }>(
        `select count(*)::int as total,
                count(*) filter (where status = 'CORRECT')::int as wins,
                count(*) filter (where status = 'INCORRECT')::int as losses,
                count(*) filter (where status = 'PENDING')::int as pending,
                coalesce(sum(sr_awarded), 0)::int as sr,
                coalesce(sum(cb_awarded), 0)::int as cb
           from prediction_picks where user_id = $1`,
        [userId],
      ),
      pool.query<{ n: number }>(`select count(*)::int as n from prediction_picks where user_id = $1 ${countStatus}`, filterParams),
    ])
    const summary = summaryRes.rows[0]
    const filteredTotal = Number(countRes.rows[0]?.n ?? 0)
    const pageCount = Math.max(1, Math.ceil(filteredTotal / HISTORY_PAGE_SIZE))
    const currentPage = Math.min(page, pageCount)
    const { rows } = await pool.query<{
      id: string
      game_id: string
      side: PredictionSide
      stake_cb: number
      pick_type: string
      sr_reward: number
      cb_reward: number
      status: string
      sr_awarded: number
      cb_awarded: number
      created_at: Date
      settled_at: Date | null
      day: string
      sport: string
      away_team: string
      home_team: string
      away_score: number | null
      home_score: number | null
      game_status: string
    }>(
      `select p.id, p.game_id, p.side, p.stake_cb, p.pick_type, p.sr_reward, p.cb_reward, p.status,
              p.sr_awarded, p.cb_awarded, p.created_at, p.settled_at,
              (p.created_at at time zone 'utc')::date::text as day,
              g.sport, g.away_team, g.home_team, g.away_score, g.home_score, g.status as game_status
         from prediction_picks p join prediction_games g on g.id = p.game_id
        where p.user_id = $1 ${listStatus}
        order by p.created_at desc, p.id desc
        limit $${filterParams.length + 1} offset $${filterParams.length + 2}`,
      [...filterParams, HISTORY_PAGE_SIZE, (currentPage - 1) * HISTORY_PAGE_SIZE],
    )
    const items: PredictionHistoryItem[] = rows.map((r) => ({
      id: r.id,
      gameId: r.game_id,
      sport: (isSport(r.sport) ? r.sport : 'NBA') as PredictionSport,
      matchup: `${r.away_team} at ${r.home_team}`,
      side: r.side,
      sideLabel: r.side === 'home' ? r.home_team : r.away_team,
      stakeCb: Number(r.stake_cb),
      pickType: r.pick_type === 'live' ? 'live' : 'pre',
      srReward: Number(r.sr_reward),
      cbReward: Number(r.cb_reward),
      status: r.status === 'CORRECT' || r.status === 'INCORRECT' ? r.status : 'PENDING',
      srAwarded: Number(r.sr_awarded),
      cbAwarded: Number(r.cb_awarded),
      createdAt: new Date(r.created_at).toISOString(),
      day: r.day,
      settledAt: r.settled_at ? new Date(r.settled_at).toISOString() : null,
      awayTeam: r.away_team,
      homeTeam: r.home_team,
      awayScore: r.away_score === null ? null : Number(r.away_score),
      homeScore: r.home_score === null ? null : Number(r.home_score),
      gameStatus: (['PRE', 'IN_PROGRESS', 'FINAL', 'POSTPONED', 'CANCELED'].includes(r.game_status) ? r.game_status : 'PRE') as PredictionGameStatus,
    }))
    return {
      items,
      total: Number(summary?.total ?? 0),
      wins: Number(summary?.wins ?? 0),
      losses: Number(summary?.losses ?? 0),
      pending: Number(summary?.pending ?? 0),
      sr: Number(summary?.sr ?? 0),
      cbWon: Number(summary?.cb ?? 0),
      page: currentPage,
      pageCount,
      status,
    }
  } catch (error) {
    console.error('[predictions] history failed', error)
    return empty
  }
}

function gameView(row: GameRow, counts: Map<string, { home: number; away: number }>): PredictionGameView {
  const c = counts.get(row.id) ?? { home: 0, away: 0 }
  const total = c.home + c.away
  const sport: PredictionSport = isSport(row.sport) ? row.sport : 'NBA'
  return {
    id: row.id,
    sport,
    league: row.league,
    name: row.name,
    awayTeam: row.away_team,
    homeTeam: row.home_team,
    awayLogo: row.away_logo,
    homeLogo: row.home_logo,
    awayScore: row.away_score,
    homeScore: row.home_score,
    status: row.status as PredictionGameStatus,
    statusDetail: row.status_detail,
    period: row.period,
    clock: row.clock,
    startTime: new Date(row.start_time).toISOString(),
    locked: row.locked,
    winnerSide: row.winner_side === 'home' || row.winner_side === 'away' ? (row.winner_side as PredictionSide) : null,
    homePct: total > 0 ? Math.round((c.home / total) * 100) : 50,
    awayPct: total > 0 ? Math.round((c.away / total) * 100) : 50,
    totalPicks: total,
  }
}

export type PredictionsBoardData = {
  games: PredictionGameView[]
  myPicks: PredictionPickView[]
  leaders: DailyLeader[]
  balanceCb: number
}

/** Loads today's board, the signed-in user's daily picks and today's SR leaders. Never throws. */
export async function getPredictionsBoardData(userId: string | null): Promise<PredictionsBoardData> {
  try {
    await maybeSyncScores().catch(() => undefined)
    const [gamesRes, countsRes, leaders, balanceRes] = await Promise.all([
      pool.query<GameRow>(
        `select * from prediction_games
          where start_time > now() - interval '36 hours' and start_time < now() + interval '48 hours'
          order by (status = 'IN_PROGRESS') desc, (status = 'PRE') desc, start_time asc
          limit 120`,
      ),
      pool.query<{ game_id: string; side: string; count: string }>(
        `select game_id, side, count(*)::text as count from prediction_picks
          where game_id in (select id from prediction_games where start_time > now() - interval '36 hours' and start_time < now() + interval '48 hours')
          group by game_id, side`,
      ),
      getDailyLeaders(25),
      userId
        ? pool.query<{ balance: string }>('select coalesce(cloutbucks_balance, 0)::float8::text as balance from wallets where user_id = $1', [userId]).catch(() => ({ rows: [] as { balance: string }[] }))
        : Promise.resolve({ rows: [] as { balance: string }[] }),
    ])
    const counts = new Map<string, { home: number; away: number }>()
    for (const row of countsRes.rows) {
      const entry = counts.get(row.game_id) ?? { home: 0, away: 0 }
      if (row.side === 'home') entry.home = Number(row.count) || 0
      if (row.side === 'away') entry.away = Number(row.count) || 0
      counts.set(row.game_id, entry)
    }
    const games = gamesRes.rows.map((row) => gameView(row, counts))

    let myPicks: PredictionPickView[] = []
    if (userId) {
      const picksRes = await pool.query<{
        id: string
        game_id: string
        side: PredictionSide
        stake_cb: number
        pick_type: string
        sr_reward: number
        cb_reward: number
        status: string
        sr_awarded: number
        cb_awarded: number
        created_at: Date
        sport: string
        away_team: string
        home_team: string
      }>(
        `select p.id, p.game_id, p.side, p.stake_cb, p.pick_type, p.sr_reward, p.cb_reward, p.status,
                p.sr_awarded, p.cb_awarded, p.created_at, g.sport, g.away_team, g.home_team
           from prediction_picks p join prediction_games g on g.id = p.game_id
          where p.user_id = $1
            and (p.created_at >= date_trunc('day', now() at time zone 'utc') or g.start_time > now() - interval '36 hours')
          order by p.created_at desc limit 60`,
        [userId],
      )
      myPicks = picksRes.rows.map((r) => ({
        id: r.id,
        gameId: r.game_id,
        sport: (isSport(r.sport) ? r.sport : 'NBA') as PredictionSport,
        matchup: `${r.away_team} at ${r.home_team}`,
        side: r.side,
        sideLabel: r.side === 'home' ? r.home_team : r.away_team,
        stakeCb: Number(r.stake_cb),
        pickType: r.pick_type === 'live' ? 'live' : 'pre',
        srReward: Number(r.sr_reward),
        cbReward: Number(r.cb_reward),
        status: r.status === 'CORRECT' || r.status === 'INCORRECT' ? r.status : 'PENDING',
        srAwarded: Number(r.sr_awarded),
        cbAwarded: Number(r.cb_awarded),
        createdAt: new Date(r.created_at).toISOString(),
      }))
    }

    return {
      games,
      myPicks,
      leaders,
      balanceCb: Number(balanceRes.rows[0]?.balance ?? 0),
    }
  } catch (error) {
    console.error('[predictions] board load failed', error)
    return { games: [], myPicks: [], leaders: await getDailyLeaders(25), balanceCb: 0 }
  }
}
