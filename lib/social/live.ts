import 'server-only'
import { pool } from '@/lib/db'

export type LiveInfo = { userId: string; roomId: string; viewers: number; href: string }

const FRESH_SECONDS = 45

/** Looks up a linked (Twitch, Kick, YouTube, TikTok) stream by its public key. Returns null for any other id. */
export async function findExternalStream(streamKey: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(streamKey)) return null
  try {
    const { rows } = await pool.query<{ url: string; status: string; name: string }>(
      `select s.external_stream_url as url, s.status, coalesce(p.username, u.name, 'A player') as name
       from live_streams s
       join "user" u on u.id = s.broadcaster_id
       left join user_profiles p on p.user_id = s.broadcaster_id
       where s.stream_key = $1 and s.stream_mode = 'external' and s.external_stream_url is not null
       limit 1`,
      [streamKey],
    )
    const row = rows[0]
    return row ? { url: row.url, live: row.status === 'live', broadcaster: row.name } : null
  } catch (error) {
    console.error('[social] external stream lookup failed', error)
    return null
  }
}

/**
 * Everyone who is broadcasting right now, keyed by user id. A player counts as live when they are a competitor
 * in a match room with an active stream (recent heartbeat), or hold a live solo stream.
 */
export async function getLiveMap(): Promise<Map<string, LiveInfo>> {
  const live = new Map<string, LiveInfo>()
  try {
    const peers = await pool.query<{ user_id: string; room_id: string; viewers: number }>(
      `select p."userId" as user_id, p."matchId" as room_id,
        (select count(*)::int from stream_peers s
           where s."matchId" = p."matchId" and s.role = 'spectator'
             and s."lastSeen" > now() - make_interval(secs => $1)) as viewers
       from stream_peers p
       where p."userId" is not null and p.role = 'competitor'
         and p."matchId" not like 'orbit-%'
         and p."streamKind" is not null and p."streamKind" <> 'none'
         and p."lastSeen" > now() - make_interval(secs => $1)`,
      [FRESH_SECONDS],
    )
    for (const row of peers.rows) {
      live.set(row.user_id, { userId: row.user_id, roomId: row.room_id, viewers: row.viewers, href: `/live/${row.room_id}` })
    }
    const streams = await pool.query<{ user_id: string; room_id: string }>(
      `select broadcaster_id as user_id, coalesce(match_id::text, stream_key) as room_id
       from live_streams where status = 'live'`,
    )
    for (const row of streams.rows) {
      if (!live.has(row.user_id)) live.set(row.user_id, { userId: row.user_id, roomId: row.room_id, viewers: 0, href: `/live/${row.room_id}` })
    }
  } catch (error) {
    console.error('[social] live map failed', error)
  }
  return live
}
