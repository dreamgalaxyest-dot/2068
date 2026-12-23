import 'server-only'
import { pool } from '@/lib/db'
import { computeQuota, type DailyQuota, type QuotaBack } from '@/lib/tiers'

/** Backs made by this user during the current UTC day. The day resets at midnight UTC. */
export async function listTodaysBacks(userId: string): Promise<QuotaBack[]> {
  const { rows } = await pool.query<{ backed_user_id: string; target_tier: string; cents: number }>(
    `SELECT backed_user_id, target_tier, cents FROM daily_backing_log
     WHERE backer_id = $1 AND day = (now() AT TIME ZONE 'utc')::date`,
    [userId],
  )
  return rows.map((r) => ({ targetUserId: r.backed_user_id, targetTier: r.target_tier, cents: r.cents }))
}

export async function getBackerTier(userId: string): Promise<string> {
  const { rows } = await pool.query<{ rank_tier: string }>('SELECT rank_tier FROM user_profiles WHERE user_id = $1', [userId])
  return rows[0]?.rank_tier ?? 'Beggar'
}

/** Today's quota progress for a competitor, from the backing log. Resets itself each UTC day. */
export async function getDailyQuota(userId: string): Promise<DailyQuota & { tier: string }> {
  const [backs, tier] = await Promise.all([listTodaysBacks(userId), getBackerTier(userId)])
  return { ...computeQuota(backs, tier), tier }
}

/** Seconds until the next UTC midnight, when the quota resets. */
export function secondsUntilReset(now = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  return Math.max(0, Math.round((next - now.getTime()) / 1000))
}
