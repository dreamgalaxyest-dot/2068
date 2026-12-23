import 'server-only'
import { pool } from '@/lib/db'

export type PlayerName = { userId: string; tag: string; avatar: string; gamertag: string | null }

const LINKED_PLATFORM: Record<string, string> = { playstation: 'psn', xbox: 'xbox', steam: 'steam', pc: 'steam' }

/** Real usernames (and the gamertag linked for the match platform) for a set of users. Never a placeholder. */
export async function namesFor(userIds: string[], platform?: string): Promise<Map<string, PlayerName>> {
  const map = new Map<string, PlayerName>()
  if (userIds.length === 0) return map
  const linked = platform ? (LINKED_PLATFORM[platform] ?? platform) : null
  const { rows } = await pool.query<{ id: string; tag: string | null; avatar: string | null; gamertag: string | null }>(
    `select d.id, d.data->>'tag' as tag, d.data->>'avatar' as avatar,
       (select l.gamertag from linked_accounts l where l."userId" = d.id and ($2::text is null or l.platform = $2) order by l.platform limit 1) as gamertag
     from documents d where d.collection = 'users' and d.id = any($1::text[])`,
    [userIds, linked],
  )
  for (const row of rows) {
    map.set(row.id, { userId: row.id, tag: row.tag || row.gamertag || 'player', avatar: row.avatar ?? '', gamertag: row.gamertag })
  }
  for (const id of userIds) if (!map.has(id)) map.set(id, { userId: id, tag: 'player', avatar: '', gamertag: null })
  return map
}

export async function tagOf(userId: string, fallback = 'player'): Promise<string> {
  const names = await namesFor([userId]).catch(() => null)
  const tag = names?.get(userId)?.tag
  return tag && tag !== 'player' ? tag : fallback
}
