/**
 * The official 7-tier hierarchy, lowest (rank 1) to highest (rank 7), with the minimum a backer may put
 * behind a player of that tier. Safe to import from client and server code.
 *
 * The arena tables store the legacy tier names (Beggar..God). They map one-to-one onto the official names,
 * so stored data never changes and every screen shows the official name.
 */
export type OfficialTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Nebula' | 'Supernova'
export type LegacyArenaTier = 'Beggar' | 'Commoner' | 'Nobleman' | 'Knight' | 'Prince' | 'King' | 'God'

export const OFFICIAL_TIERS: readonly { tier: OfficialTier; rank: number; minCents: number; legacy: LegacyArenaTier }[] = [
  { tier: 'Bronze', rank: 1, minCents: 100, legacy: 'Beggar' },
  { tier: 'Silver', rank: 2, minCents: 200, legacy: 'Commoner' },
  { tier: 'Gold', rank: 3, minCents: 300, legacy: 'Nobleman' },
  { tier: 'Platinum', rank: 4, minCents: 400, legacy: 'Knight' },
  { tier: 'Diamond', rank: 5, minCents: 500, legacy: 'Prince' },
  { tier: 'Nebula', rank: 6, minCents: 600, legacy: 'King' },
  { tier: 'Supernova', rank: 7, minCents: 1000, legacy: 'God' },
]

export const TOP_TIER_RANK = 7

const BY_NAME = new Map<string, (typeof OFFICIAL_TIERS)[number]>()
for (const t of OFFICIAL_TIERS) {
  BY_NAME.set(t.tier, t)
  BY_NAME.set(t.legacy, t)
}

/** Accepts an official or legacy tier name. Unknown or missing values fall back to Bronze. */
export function tierInfo(name: string | null | undefined) {
  return BY_NAME.get(name ?? '') ?? OFFICIAL_TIERS[0]
}

export const officialTierName = (name: string | null | undefined): OfficialTier => tierInfo(name).tier
export const tierRankOf = (name: string | null | undefined): number => tierInfo(name).rank
export const tierMinimumCents = (name: string | null | undefined): number => tierInfo(name).minCents

export const formatTierMinimum = (name: string | null | undefined): string => {
  const cents = tierMinimumCents(name)
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}

/** Same minimum in CloutBucks (CB), the only stake used across matches, tickets and tier badges. */
export const formatTierMinimumCb = (name: string | null | undefined): string => {
  const cents = tierMinimumCents(name)
  return `${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} CB`
}

/** Daily mandatory backing quota thresholds. */
export const QUOTA_UNIQUE_PLAYERS = 25
export const QUOTA_TOTAL_CENTS = 2500
export const QUOTA_HIGHER_TIER_BACKS = 1

export type QuotaBack = {
  /** The backed player's user id. */
  targetUserId: string
  /** The backed player's tier (official or legacy name). */
  targetTier: string
  cents: number
}

export type DailyQuota = {
  uniquePlayersBackedToday: number
  totalDollarsBackedToday: number
  higherTierBacksToday: number
  volumeComplete: boolean
  /** True for rank 7 where the rule does not apply. */
  higherTierRequired: boolean
  higherTierComplete: boolean
  isDailyQuotaComplete: boolean
}

/**
 * Pure quota rules. Volume: 25 unique players OR $25.00 total. Higher tier: one back on a player whose tier
 * rank is above the backer's, required for ranks 1 to 6 and satisfied automatically at rank 7.
 * Backing the same player again adds dollars but counts as one unique player.
 */
export function computeQuota(backs: readonly QuotaBack[], backerTier: string | null | undefined): DailyQuota {
  const backerRank = tierRankOf(backerTier)
  const players = new Set<string>()
  let cents = 0
  let higher = 0
  for (const back of backs) {
    players.add(back.targetUserId)
    cents += back.cents
    if (tierRankOf(back.targetTier) > backerRank) higher += 1
  }
  const higherTierRequired = backerRank < TOP_TIER_RANK
  const volumeComplete = players.size >= QUOTA_UNIQUE_PLAYERS || cents >= QUOTA_TOTAL_CENTS
  const higherTierComplete = !higherTierRequired || higher >= QUOTA_HIGHER_TIER_BACKS
  return {
    uniquePlayersBackedToday: players.size,
    totalDollarsBackedToday: cents / 100,
    higherTierBacksToday: higher,
    volumeComplete,
    higherTierRequired,
    higherTierComplete,
    isDailyQuotaComplete: volumeComplete && higherTierComplete,
  }
}

export type UserActivityState = 'IDLE' | 'IN_MATCH' | 'MATCHMAKING_QUEUE' | 'GOING_LIVE'
export type MembershipStatus = 'ACTIVE_MEMBER' | 'FREE_TRIAL' | 'EXPIRED' | 'FAN_MODE'

/** Mandatory backing reminders are shown only for competitors who are idle with an unfinished quota. */
export function shouldShowQuotaPopup(input: {
  membershipStatus: MembershipStatus
  activity: UserActivityState
  isDailyQuotaComplete: boolean
}): boolean {
  if (input.membershipStatus === 'FAN_MODE' || input.membershipStatus === 'EXPIRED') return false
  if (input.isDailyQuotaComplete) return false
  return input.activity === 'IDLE'
}
