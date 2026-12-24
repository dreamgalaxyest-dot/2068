import { NextResponse } from 'next/server'
import { listLounges } from '@/lib/lounges'
import { listScheduledMatches } from '@/lib/scheduled-matches'
import { searchPlayers } from '@/lib/social/players'
import type { Gamertag } from '@/lib/social/players'
import type { RankTier } from '@/lib/data'

export const dynamic = 'force-dynamic'

export type SearchHit = {
  id: string
  kind: 'player' | 'match' | 'lobby'
  title: string
  subtitle: string
  href: string
  player?: {
    avatar: string
    tier: RankTier
    gamertags: Gamertag[]
    live: boolean
    viewers: number
    liveHref: string | null
  }
}

const PER_GROUP = 5

/** Read-only search across data the public pages already expose: players, open matches and lounges. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const q = (params.get('q') ?? '').trim().toLowerCase().slice(0, 60)
  const liveOnly = params.get('live') === '1'

  if (liveOnly) {
    const players = await searchPlayers(q, { liveOnly: true, limit: 20 })
    return NextResponse.json({ hits: players.map(toPlayerHit) }, { headers: { 'Cache-Control': 'no-store' } })
  }
  if (q.length < 2) return NextResponse.json({ hits: [] satisfies SearchHit[] })

  const [players, matches, lounges] = await Promise.all([
    searchPlayers(q, { limit: 8 }),
    listScheduledMatches(['crowdfunding', 'funded', 'live']).catch(() => []),
    listLounges().catch(() => []),
  ])

  const hits: SearchHit[] = [
    ...players.map(toPlayerHit),
    ...matches
      .filter((m) => `${m.title} ${m.game} ${m.hostName}`.toLowerCase().includes(q))
      .slice(0, PER_GROUP)
      .map((m) => ({
        id: `match-${m.id}`,
        kind: 'match' as const,
        title: m.title,
        subtitle: `${m.game} · ${m.status === 'live' ? 'Live now' : m.status === 'funded' ? 'Funded' : 'Backing open'}`,
        href: '/crowdfund',
      })),
    ...lounges
      .filter((l) => `${l.name} ${l.gameTitle} ${l.hostName}`.toLowerCase().includes(q))
      .slice(0, PER_GROUP)
      .map((l) => ({
        id: `lobby-${l.id}`,
        kind: 'lobby' as const,
        title: l.name,
        subtitle: `${l.gameTitle} · ${l.playerCount} ${l.playerCount === 1 ? 'player' : 'players'}`,
        href: `/lounges/${l.category}/${l.id}`,
      })),
  ]

  return NextResponse.json({ hits }, { headers: { 'Cache-Control': 'no-store' } })
}

function toPlayerHit(p: Awaited<ReturnType<typeof searchPlayers>>[number]): SearchHit {
  const tags = p.gamertags.map((g) => g.gamertag).join(' · ')
  return {
    id: `player-${p.userId}`,
    kind: 'player',
    title: p.tag,
    subtitle: tags || p.tier,
    href: `/profile/${encodeURIComponent(p.tag)}`,
    player: { avatar: p.avatar, tier: p.tier, gamertags: p.gamertags, live: p.live, viewers: p.viewers, liveHref: p.liveHref },
  }
}
