import 'server-only'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { arenaMatches, userProfiles, type ArenaGenre, type ArenaMatchStatus, type ArenaPlatform, type ArenaRankTier } from '@/lib/db/schema'

export type Challenge = {
  id: string
  hostId: string
  handle: string
  avatarUrl: string | null
  tier: ArenaRankTier
  rating: number
  verifiedOnPlatform: boolean
  genre: ArenaGenre
  platform: ArenaPlatform
  gameTitle: string
  status: ArenaMatchStatus
  backerCount: number
  maxBackers: number
  crossplay: boolean
  /** CloutBucks the host has escrowed; the challenger matches it on accept. Zero means no wager. */
  wagerCb: number
  playerTarget: number
  minBackingCents: number
  /** null means no cap. */
  maxBackingCents: number | null
  createdAt: string
}

/** Escrowed wager per open challenge. A failed lookup shows challenges without wagers rather than hiding them. */
async function wagerOffers(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (ids.length === 0) return out
  try {
    const list = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)
    const res = await db.execute(sql`select match_id::text as match_id, cloutbucks::int as cb from match_wager_offers where match_id in (${list})`)
    for (const row of res.rows as { match_id: string; cb: number }[]) out.set(row.match_id, Number(row.cb))
  } catch (error) {
    console.error('[challenges] wager lookup failed', error)
  }
  return out
}

/** Open and live 1v1 matches with the host's public profile, newest first. Never throws: the hub renders empty. */
export async function listChallenges(limit = 40): Promise<Challenge[]> {
  try {
    const rows = await db
      .select({ match: arenaMatches, host: userProfiles })
      .from(arenaMatches)
      .innerJoin(userProfiles, eq(userProfiles.userId, arenaMatches.hostId))
      .where(and(eq(arenaMatches.mode, '1v1'), inArray(arenaMatches.status, ['open', 'live'])))
      .orderBy(desc(arenaMatches.createdAt))
      .limit(limit)

    const wagers = await wagerOffers((rows ?? []).map(({ match }) => match.id))

    return (rows ?? []).map(({ match, host }) => ({
      wagerCb: wagers.get(match.id) ?? 0,
      id: match.id,
      hostId: match.hostId,
      handle: host.username,
      avatarUrl: host.avatarUrl,
      tier: host.rankTier,
      rating: host.skillRating + host.backerRating,
      verifiedOnPlatform:
        match.platform === 'playstation' ? !!host.psnId : match.platform === 'xbox' ? !!host.xboxGamertag : !!host.steamId,
      genre: match.genre,
      platform: match.platform,
      gameTitle: match.gameTitle,
      status: match.status,
      backerCount: match.backerCount,
      maxBackers: match.maxBackers,
      crossplay: match.crossplay,
      playerTarget: match.playerTarget,
      minBackingCents: match.minBackingCents,
      maxBackingCents: match.maxBackingCents,
      createdAt: match.createdAt.toISOString(),
    }))
  } catch (error) {
    console.error('[matchmaking] could not load challenges', error)
    return []
  }
}

export async function getArenaTier(userId: string): Promise<ArenaRankTier | null> {
  try {
    const [row] = await db.select({ tier: userProfiles.rankTier }).from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1)
    return row?.tier ?? null
  } catch {
    return null
  }
}
