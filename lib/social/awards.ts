import 'server-only'
import { pool } from '@/lib/db'
import { AWARDS, type AwardKey, type EarnedAward } from '@/lib/trophies'

/** Grants any milestone plaque the player's verified win count has reached, then returns everything they hold. */
export async function syncAndListAwards(userId: string, wins: number): Promise<EarnedAward[]> {
  try {
    const due = AWARDS.filter((a) => a.autoWins !== undefined && wins >= a.autoWins).map((a) => a.key)
    if (due.length > 0) {
      await pool.query(
        `insert into user_awards (user_id, award_key)
         select $1, k from unnest($2::text[]) as k
         on conflict do nothing`,
        [userId, due],
      )
    }
    const { rows } = await pool.query<{ award_key: AwardKey; awarded_at: Date }>(
      'select award_key, awarded_at from user_awards where user_id = $1 order by awarded_at',
      [userId],
    )
    return rows.map((r) => ({ key: r.award_key, awardedAt: r.awarded_at.toISOString() }))
  } catch (error) {
    console.error('[awards] sync failed', error)
    return []
  }
}
