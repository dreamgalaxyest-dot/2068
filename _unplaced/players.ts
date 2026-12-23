import 'server-only'
import { pool } from '@/lib/db'
import { store } from '@/lib/db/doc-store'
import { rankTiers, tierForRating, type MatchResult, type RankTier } from '@/lib/data'
import { getPointTotalsMany } from '@/lib/points'
import { totalPoints } from '@/lib/progression'
import { getPlayerSummary, getRecentMatches } from '@/lib/stats'
import { TAG_PATTERN } from '@/lib/tag-pattern'
import { syncAndListAwards } from '@/lib/social/awards'
import { getLiveMap } from '@/lib/social/live'
import type { EarnedAward } from '@/lib/trophies'

export type Gamertag = { platform: 'psn' | 'xbox' | 'steam'; gamertag: string }

export type PlayerHit = {
  userId: string
  tag: string
  avatar: string
  tier: RankTier
  gamertags: Gamertag[]
  live: boolean
  viewers: number
  liveHref: string | null
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

async function loadGamertags(userIds: string[]): Promise<Map<string, Gamertag[]>> {
  const map = new Map<string, Gamertag[]>()
  if (userIds.length === 0) return map
  try {
    const { rows } = await pool.query<{ userId: string; platform: Gamertag['platform']; gamertag: string }>(
      `select "userId", platform, gamertag from linked_accounts where "userId" = any($1::text[])`,
      [userIds],
    )
    for (const row of rows) map.set(row.userId, [...(map.get(row.userId) ?? []), { platform: row.platform, gamertag: row.gamertag }])
  } catch (error) {
    console.error('[players] gamertags failed', error)
  }
  return map
}

async function tiersFor(userIds: string[]): Promise<Map<string, RankTier>> {
  const totals = await getPointTotalsMany(userIds)
  return new Map(userIds.map((id) => {
    const t = totals.get(id)
    return [id, tierForRating(t ? totalPoints(t.srPoints, t.brPoints) : 0)] as const
  }))
}

async function hydrate(rows: { id: string; tag: string; avatar: string }[]): Promise<PlayerHit[]> {
  const ids = rows.map((r) => r.id)
  const [tiers, tags, live] = await Promise.all([tiersFor(ids), loadGamertags(ids), getLiveMap()])
  return rows.map((r) => {
    const info = live.get(r.id)
    return {
      userId: r.id,
      tag: r.tag,
      avatar: r.avatar,
      tier: tiers.get(r.id) ?? 'Bronze',
      gamertags: tags.get(r.id) ?? [],
      live: Boolean(info),
      viewers: info?.viewers ?? 0,
      liveHref: info?.href ?? null,
    }
  })
}

/** Players matching `query` by username, linked gamertag (PSN / Xbox / PC) or tier name. Live players sort first. */
export async function searchPlayers(query: string, opts: { liveOnly?: boolean; limit?: number } = {}): Promise<PlayerHit[]> {
  const limit = Math.min(opts.limit ?? 12, 30)
  const q = query.trim().toLowerCase().slice(0, 40)
  try {
    if (opts.liveOnly) {
      const live = await getLiveMap()
      const ids = [...live.keys()].slice(0, 60)
      if (ids.length === 0) return []
      const { rows } = await pool.query<{ id: string; tag: string; avatar: string }>(
        `select id, data->>'tag' as tag, coalesce(data->>'avatar', '') as avatar
         from documents where collection = 'users' and id = any($1::text[]) and coalesce(data->>'tag', '') <> ''`,
        [ids],
      )
      const hits = await hydrate(rows)
      return hits.filter((h) => !q || h.tag.toLowerCase().includes(q)).sort((a, b) => b.viewers - a.viewers).slice(0, limit)
    }
    if (q.length < 2) return []

    const pattern = `%${escapeLike(q)}%`
    const tierMatch = rankTiers.find((t) => t.tier.toLowerCase().startsWith(q))
    const { rows } = await pool.query<{ id: string; tag: string; avatar: string }>(
      `select d.id, d.data->>'tag' as tag, coalesce(d.data->>'avatar', '') as avatar
       from documents d
       where d.collection = 'users' and coalesce(d.data->>'tag', '') <> ''
         and (lower(d.data->>'tag') like $1 escape '\\'
           or exists (select 1 from linked_accounts l where l."userId" = d.id and lower(l.gamertag) like $1 escape '\\'))
       limit 40`,
      [pattern],
    )
    let candidates = rows
    if (tierMatch) {
      const { rows: all } = await pool.query<{ id: string; tag: string; avatar: string }>(
        `select id, data->>'tag' as tag, coalesce(data->>'avatar', '') as avatar
         from documents where collection = 'users' and coalesce(data->>'tag', '') <> '' limit 200`,
      )
      const tiers = await tiersFor(all.map((r) => r.id))
      const extra = all.filter((r) => tiers.get(r.id) === tierMatch.tier && !candidates.some((c) => c.id === r.id))
      candidates = [...candidates, ...extra]
    }
    const hits = await hydrate(candidates.slice(0, 60))
    return hits.sort((a, b) => Number(b.live) - Number(a.live) || a.tag.localeCompare(b.tag)).slice(0, limit)
  } catch (error) {
    console.error('[players] search failed', error)
    return []
  }
}

export type PublicProfile = PlayerHit & {
  mainGame: string
  wins: number
  losses: number
  winPct: number
  winStreak: number
  position: number | null
  sr: number
  cloutbucksWonCents: number
  backingReceivedCents: number
  matches: MatchResult[]
  awards: EarnedAward[]
}

export async function resolveUserId(handle: string): Promise<string | null> {
  if (!TAG_PATTERN.test(handle)) return null
  const claim = await store().collection('usernames').doc(handle.toLowerCase()).get()
  const userId = claim.exists ? claim.data()?.userId : undefined
  return typeof userId === 'string' ? userId : null
}

export async function getPublicProfile(handle: string): Promise<PublicProfile | null> {
  const userId = await resolveUserId(handle)
  if (!userId) return null
  const [doc, summary, matches] = await Promise.all([
    store().collection('users').doc(userId).get(),
    getPlayerSummary(userId),
    getRecentMatches(userId, 10),
  ])
  const data = doc.data() ?? {}
  const tag = typeof data.tag === 'string' && data.tag ? data.tag : handle
  const [[hit], awards, money] = await Promise.all([
    hydrate([{ id: userId, tag, avatar: typeof data.avatar === 'string' ? data.avatar : '' }]),
    syncAndListAwards(userId, summary.wins),
    pool
      .query<{ won: string; backing: string }>(
        `select
           (select coalesce(sum(delta), 0) from cloutbucks_ledger where user_id = $1 and kind in ('wager_win', 'gift_received'))::text as won,
           (select coalesce(sum(cents), 0) from daily_backing_log where backed_user_id = $1)::text as backing`,
        [userId],
      )
      .then((r) => r.rows[0])
      .catch(() => ({ won: '0', backing: '0' })),
  ])
  let winStreak = 0
  for (const m of matches) {
    if (m.result !== 'W') break
    winStreak += 1
  }
  const played = summary.wins + summary.losses
  return {
    ...hit,
    mainGame: typeof data.mainGame === 'string' ? data.mainGame : '',
    wins: summary.wins,
    losses: summary.losses,
    winPct: played ? Math.round((summary.wins / played) * 100) : 0,
    winStreak,
    position: summary.position,
    sr: summary.sr,
    cloutbucksWonCents: Number(money.won),
    backingReceivedCents: Number(money.backing),
    matches,
    awards,
  }
}
