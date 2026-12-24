import { getMembership } from '@/lib/access'
import { respond } from '@/lib/fintech/http'
import { getDailyQuota, secondsUntilReset } from '@/lib/quota'
import { getSessionUser, HttpError } from '@/lib/session'
import { officialTierName, tierRankOf } from '@/lib/tiers'

export const dynamic = 'force-dynamic'

/** Today's mandatory backing quota and the viewer's membership status. Fan Mode users have no quota. */
export async function GET() {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new HttpError(401, 'Sign in required.')
    const [membership, quota] = await Promise.all([getMembership(user), getDailyQuota(user.id)])
    const quotaApplies = membership.membershipStatus === 'ACTIVE_MEMBER' || membership.membershipStatus === 'FREE_TRIAL'
    return {
      membershipStatus: membership.membershipStatus,
      freeTrialExpired: membership.freeTrialExpired,
      quotaApplies,
      tier: officialTierName(quota.tier),
      tierRank: tierRankOf(quota.tier),
      uniquePlayersBackedToday: quota.uniquePlayersBackedToday,
      totalDollarsBackedToday: quota.totalDollarsBackedToday,
      higherTierBacksToday: quota.higherTierBacksToday,
      volumeComplete: quota.volumeComplete,
      higherTierRequired: quota.higherTierRequired,
      higherTierComplete: quota.higherTierComplete,
      isDailyQuotaComplete: !quotaApplies || quota.isDailyQuotaComplete,
      resetsInSeconds: secondsUntilReset(),
    }
  })
}
