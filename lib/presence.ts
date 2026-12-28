import 'server-only'
import { pool } from '@/lib/db'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'

/**
 * Global real-time presence. Every open tab that belongs to a signed-in player sends a heartbeat; the
 * server stores it on `user_profiles.last_seen_at`. A player counts as online while their last heartbeat is
 * inside the online window, so closed tabs and dropped connections leave the counter within 10 seconds.
 */
export const PRESENCE_ONLINE_SECONDS = 10

export type PresenceEntry = { userId: string; tag: string; avatar: string; lastSeenAt: string }

/** Marks the player as online right now. Creates the profile row on first use. */
export async function touchPresence(user: ArenaUser): Promise<void> {
  await ensureProfile(user)
  await pool.query(`update user_profiles set last_seen_at = now() where user_id = $1`, [user.id])
}

/** Presence leave event: drops the player from the online counter immediately. */
export async function leavePresence(userId: string): Promise<void> {
  await pool.query(`update user_profiles set last_seen_at = now() - interval '1 day' where user_id = $1`, [userId])
}

/** Number of signed-in players whose heartbeat is inside the online window. */
export async function getOnlineCount(): Promise<number> {
  try {
    const result = await pool.query<{ online: number }>(
      `select count(*)::int as online from user_profiles
       where last_seen_at > now() - make_interval(secs => $1)`,
      [PRESENCE_ONLINE_SECONDS],
    )
    return Number(result.rows[0]?.online ?? 0)
  } catch (error) {
    console.error('[presence] online count failed', error)
    return 0
  }
}

/** Online players, newest heartbeat first, for radar and roster displays. */
export async function getOnlinePlayers(limit = 60): Promise<PresenceEntry[]> {
  try {
    const result = await pool.query<{ user_id: string; username: string; avatar_url: string | null; last_seen_at: Date }>(
      `select user_id, username, avatar_url, last_seen_at from user_profiles
       where last_seen_at > now() - make_interval(secs => $1)
       order by last_seen_at desc limit $2`,
      [PRESENCE_ONLINE_SECONDS, limit],
    )
    return result.rows.map((row) => ({
      userId: row.user_id,
      tag: row.username,
      avatar: row.avatar_url ?? '',
      lastSeenAt: row.last_seen_at.toISOString(),
    }))
  } catch (error) {
    console.error('[presence] online players failed', error)
    return []
  }
}
