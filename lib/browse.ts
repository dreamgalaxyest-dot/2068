import 'server-only'
import { pool } from '@/lib/db'
import { CATALOG, CATEGORIES, type CategoryId } from '@/lib/game-catalog'
import { getLiveMap } from '@/lib/social/live'
import { listScheduledMatches, type ScheduledMatch } from '@/lib/scheduled-matches'

export type LiveChannel = {
  userId: string
  name: string
  href: string
  viewers: number
}

export type Lobby = ScheduledMatch & {
  category: CategoryId | null
  openSlots: number
}

/** Maps a free-text match game to a catalog category, matching on title or edition. */
export function categoryForGame(game: string): CategoryId | null {
  const needle = game.trim().toLowerCase()
  if (!needle) return null
  const hit = CATALOG.find(
    (g) => g.title.toLowerCase() === needle || needle.includes(g.title.toLowerCase()) || g.editions.some((e) => e.toLowerCase() === needle),
  )
  return hit?.category ?? null
}

export async function getLiveChannels(): Promise<LiveChannel[]> {
  const live = await getLiveMap()
  if (live.size === 0) return []
  const ids = [...live.keys()]
  let names = new Map<string, string>()
  try {
    const { rows } = await pool.query<{ id: string; name: string }>(
      `select u.id, coalesce(p.username, u.name, 'A player') as name
       from "user" u left join user_profiles p on p.user_id = u.id
       where u.id = any($1::text[])`,
      [ids],
    )
    names = new Map(rows.map((r) => [r.id, r.name]))
  } catch (error) {
    console.error('[browse] channel names failed', error)
  }
  return [...live.values()]
    .map((info) => ({ userId: info.userId, name: names.get(info.userId) ?? 'A player', href: info.href, viewers: info.viewers }))
    .sort((a, b) => b.viewers - a.viewers)
}

export async function getLobbies(): Promise<Lobby[]> {
  const matches = await listScheduledMatches(['crowdfunding', 'funded', 'live'], 100)
  return matches.map((match) => ({
    ...match,
    category: categoryForGame(match.game),
    openSlots: Math.max(0, match.playerTarget - match.players.length),
  }))
}

export const isCategoryId = (value: string | undefined): value is CategoryId => CATEGORIES.some((c) => c.id === value)
