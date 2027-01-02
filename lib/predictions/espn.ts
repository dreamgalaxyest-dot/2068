import type { PredictionGameStatus, PredictionSide, PredictionSport } from '@/lib/predictions/types'

type SportConfig = {
  sport: PredictionSport
  league: string
  path: string
  /** cdn.espn.com scoreboard fallback when site.api.espn.com refuses a request. */
  cdnPath?: string
  /** Final period/quarter/inning. Submissions lock once the game reaches the cutoff. */
  finalPeriod: number
  cutoff: 'last2min' | 'inning9' | 'soccer85'
}

export const ESPN_SPORTS: SportConfig[] = [
  { sport: 'NBA', league: 'nba', path: 'basketball/nba', cdnPath: 'nba', finalPeriod: 4, cutoff: 'last2min' },
  { sport: 'NFL', league: 'nfl', path: 'football/nfl', cdnPath: 'nfl', finalPeriod: 4, cutoff: 'last2min' },
  { sport: 'MLB', league: 'mlb', path: 'baseball/mlb', cdnPath: 'mlb', finalPeriod: 9, cutoff: 'inning9' },
  { sport: 'NHL', league: 'nhl', path: 'hockey/nhl', finalPeriod: 3, cutoff: 'last2min' },
  { sport: 'Soccer', league: 'soccer', path: 'soccer/all', cdnPath: 'soccer', finalPeriod: 2, cutoff: 'soccer85' },
]

export type NormalizedGame = {
  id: string
  sport: PredictionSport
  league: string
  name: string
  awayTeam: string
  homeTeam: string
  awayLogo: string | null
  homeLogo: string | null
  awayScore: number | null
  homeScore: number | null
  status: PredictionGameStatus
  statusDetail: string
  period: number | null
  clock: string | null
  startTime: string
  locked: boolean
  winnerSide: PredictionSide | null
}

type EspnTeam = { displayName?: string; shortDisplayName?: string; name?: string; abbreviation?: string; logo?: string }
type EspnCompetitor = {
  homeAway?: string
  score?: string | number
  winner?: boolean
  team?: EspnTeam | string
  logo?: string
}
type EspnEvent = {
  id?: string
  name?: string
  date?: string
  status?: {
    period?: number
    displayClock?: string
    type?: { state?: string; completed?: boolean; name?: string; description?: string; detail?: string; shortDetail?: string }
  }
  competitions?: { competitors?: EspnCompetitor[] }[]
}

const clockSeconds = (clock: string | null | undefined): number | null => {
  if (!clock) return null
  const m = clock.match(/^(\d+):(\d{1,2})/)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

const soccerMinute = (clock: string | null | undefined): number => {
  if (!clock) return 0
  const m = clock.match(/^(\d+)/)
  if (!m) return 0
  const first = Number(m[1])
  // ESPN soccer clocks are usually minutes ("75'" or "75:00"); guard against mm:ss style values.
  return clock.includes(':') && first > 130 ? Math.floor(first / 60) : first
}

/** True once a game is past the live cutoff or finished, so new picks must be refused. */
export function isPastCutoff(cfg: SportConfig, status: PredictionGameStatus, period: number | null, clock: string | null): boolean {
  if (status === 'FINAL' || status === 'POSTPONED' || status === 'CANCELED') return true
  if (status !== 'IN_PROGRESS') return false
  const p = period ?? 0
  if (cfg.cutoff === 'inning9') return p >= 9
  if (cfg.cutoff === 'soccer85') return p >= 2 && soccerMinute(clock) >= 85
  if (p < cfg.finalPeriod) return false
  const secs = clockSeconds(clock)
  // If the final period is running with no readable clock, lock it rather than allow late picks.
  return secs === null ? true : secs <= 120
}

function parseStatus(type: NonNullable<NonNullable<EspnEvent['status']>['type']> | undefined, completed: boolean): PredictionGameStatus {
  const name = (type?.name ?? '').toUpperCase()
  if (name.includes('POSTPONED')) return 'POSTPONED'
  if (name.includes('CANCELED') || name.includes('CANCELLED')) return 'CANCELED'
  if (type?.state === 'in') return 'IN_PROGRESS'
  if (type?.state === 'post' || completed) return 'FINAL'
  return 'PRE'
}

function normalizeEvent(cfg: SportConfig, event: EspnEvent, now: number): NormalizedGame | null {
  if (!event.id) return null
  const competition = event.competitions?.[0]
  const competitors = competition?.competitors ?? []
  const home = competitors.find((c) => c.homeAway === 'home')
  const away = competitors.find((c) => c.homeAway === 'away')
  if (!home || !away) return null
  const start = event.date ? new Date(event.date) : null
  if (!start || Number.isNaN(start.getTime())) return null

  const status = parseStatus(event.status?.type, event.status?.type?.completed === true)
  // Only sync today's games and games still near today, to keep the board focused.
  const startMs = start.getTime()
  if (startMs < now - 36 * 3600_000 || startMs > now + 48 * 3600_000) return null

  const period = typeof event.status?.period === 'number' && event.status.period > 0 ? event.status.period : null
  const clock = event.status?.displayClock || null
  const toScore = (v: unknown) => {
    if (v === undefined || v === null || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? Math.trunc(n) : null
  }
  const homeScore = toScore(home.score)
  const awayScore = toScore(away.score)

  let winnerSide: PredictionSide | null = null
  if (status === 'FINAL') {
    if (homeScore !== null && awayScore !== null && homeScore !== awayScore) {
      winnerSide = homeScore > awayScore ? 'home' : 'away'
    } else if (home.winner === true && away.winner !== true) {
      winnerSide = 'home'
    } else if (away.winner === true && home.winner !== true) {
      winnerSide = 'away'
    }
  }

  const teamName = (c: EspnCompetitor, fallback: string) => {
    if (typeof c.team === 'string' && c.team.trim()) return c.team.trim()
    const t = typeof c.team === 'object' && c.team ? c.team : null
    return t?.displayName ?? t?.shortDisplayName ?? t?.name ?? fallback
  }
  const teamLogo = (c: EspnCompetitor) => c.logo ?? (typeof c.team === 'object' && c.team ? c.team.logo : null) ?? null

  return {
    id: String(event.id),
    sport: cfg.sport,
    league: cfg.league,
    name: event.name ?? '',
    awayTeam: teamName(away, 'Away'),
    homeTeam: teamName(home, 'Home'),
    awayLogo: teamLogo(away),
    homeLogo: teamLogo(home),
    awayScore,
    homeScore,
    status,
    statusDetail: event.status?.type?.shortDetail ?? event.status?.type?.detail ?? event.status?.type?.description ?? status,
    period,
    clock,
    startTime: start.toISOString(),
    locked: isPastCutoff(cfg, status, period, clock),
    winnerSide,
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
    headers: { accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

/** One sport's events: public site.api scoreboard, then site.web.api, then the ESPN CDN scoreboard copy. */
async function fetchSportEvents(cfg: SportConfig): Promise<EspnEvent[]> {
  const urls = [
    `https://site.api.espn.com/apis/site/v2/sports/${cfg.path}/scoreboard`,
    `https://site.web.api.espn.com/apis/site/v2/sports/${cfg.path}/scoreboard`,
    ...(cfg.cdnPath ? [`https://cdn.espn.com/core/${cfg.cdnPath}/scoreboard?xhr=1`] : []),
  ]
  let lastError: unknown = new Error('No ESPN endpoint available')
  for (const url of urls) {
    try {
      const data = await getJson<{ events?: EspnEvent[]; content?: { sbData?: { events?: EspnEvent[] } } }>(url)
      const events = data.events ?? data.content?.sbData?.events
      if (Array.isArray(events)) return events
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

/** Fetches today's ESPN scoreboards for all five sports. A failed sport is skipped, not fatal. */
export async function fetchEspnGames(): Promise<NormalizedGame[]> {
  const now = Date.now()
  const results = await Promise.all(
    ESPN_SPORTS.map(async (cfg) => {
      try {
        const events = await fetchSportEvents(cfg)
        return events.map((e) => normalizeEvent(cfg, e, now)).filter((g): g is NormalizedGame => Boolean(g))
      } catch (error) {
        console.error('[predictions] ESPN fetch failed', cfg.sport, error instanceof Error ? error.message : error)
        return []
      }
    }),
  )
  return results.flat()
}
