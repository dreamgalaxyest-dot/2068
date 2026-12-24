import 'server-only'
import { and, desc, eq, inArray } from 'drizzle-orm'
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
  createdAt: string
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

    return (rows ?? []).map(({ match, host }) => ({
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
