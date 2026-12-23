import type {
  ArenaCompetitionKind,
  ArenaGenre,
  ArenaMode,
  ArenaPlatform,
  ArenaRankTier,
  ArenaSplitKind,
  ProfileRole,
} from '@/lib/db/schema'
import { OFFICIAL_TIERS } from '@/lib/tiers'

export const ARENA_MODES: readonly ArenaMode[] = ['solo', '1v1', 'team']
export const ARENA_GENRES: readonly ArenaGenre[] = ['basketball', 'fighting', 'football', 'soccer', 'racing', 'battle_royale']
export const ARENA_PLATFORMS: readonly ArenaPlatform[] = ['playstation', 'xbox', 'steam']
export const COMPETITION_KINDS: readonly ArenaCompetitionKind[] = ['standard', 'tournament', 'world_championship']

/** Mandatory wallet floor: a wallet must still hold this much available after backing, and to create a match. */
export const WALLET_FLOOR_CENTS = 2500

/** Hard cap on distinct backers per match. The schema also enforces it with a CHECK constraint. */
export const MAX_BACKERS_PER_MATCH = 100

/** CloutBucks per dollar converted. */
export const CLOUTBUCKS_PER_DOLLAR = 2

/** CloutBucks a player receives for each SR or BR point they spend: points double when converted. */
export const POINTS_TO_CLOUTBUCKS = 2

/** The wallet stores CloutBucks in hundredths, so one whole CloutBuck is 100 stored units. */
export const CLOUTBUCK_UNITS = 100

/** Largest number of points that can be spent in a single conversion. */
export const MAX_POINTS_PER_CONVERSION = 100_000

export const MIN_DEPOSIT_CENTS = 500
export const MAX_DEPOSIT_CENTS = 100_000
export const MIN_WITHDRAWAL_CENTS = 100
export const MAX_WITHDRAWAL_CENTS = 500_000

/** Card deposits cannot be withdrawn until they have cleared this many days, which covers early chargebacks. */
export const DEPOSIT_HOLD_DAYS = 7

/** Platform cut in basis points, by split. 70/30 flagship, 90/10 for verified independent creators. */
export const SPLITS: Record<ArenaSplitKind, { platformBps: number; ledgerType: 'payout_70_30' | 'payout_90_10' }> = {
  flagship_70_30: { platformBps: 3000, ledgerType: 'payout_70_30' },
  creator_90_10: { platformBps: 1000, ledgerType: 'payout_90_10' },
}

/** Skill Rating points for a standard win. Tournament wins are 3x, World Championship wins 5x. */
export const BASE_SR_POINTS = 25
export const SR_MULTIPLIER: Record<ArenaCompetitionKind, number> = { standard: 1, tournament: 3, world_championship: 5 }

/** Backer Rating per dollar backed: 1 for competitors, 2 for fans. */
export const BR_PER_DOLLAR: Record<ProfileRole, number> = { competitor: 1, fan: 2 }

/**
 * Rank tiers by combined points (skill_rating + backer_rating). A new account starts at 500 + 500 = Beggar.
 * Thresholds mirror the spacing of the existing bracket tiers in lib/data.ts.
 */
export const ARENA_RANK_TIERS: readonly { tier: ArenaRankTier; min: number }[] = [
  { tier: 'Beggar', min: 0 },
  { tier: 'Commoner', min: 1100 },
  { tier: 'Nobleman', min: 1500 },
  { tier: 'Knight', min: 1900 },
  { tier: 'Prince', min: 2300 },
  { tier: 'King', min: 2700 },
  { tier: 'God', min: 3100 },
]

export function rankTierFor(skillRating: number, backerRating: number): ArenaRankTier {
  const points = skillRating + backerRating
  let current = ARENA_RANK_TIERS[0].tier
  for (const t of ARENA_RANK_TIERS) if (points >= t.min) current = t.tier
  return current
}

/**
 * Minimum per-tap backing, in cents, set by the tier of the player being backed (not the backer's own tier).
 * Bronze $1, Silver $2, Gold $3, Platinum $4, Diamond $5, Nebula $6, Supernova $10. Keyed by the stored tier names.
 */
export const TIER_MIN_BACKING_CENTS = Object.fromEntries(OFFICIAL_TIERS.map((t) => [t.legacy, t.minCents])) as Record<
  ArenaRankTier,
  number
>

export const MAX_TAP_CENTS = 50_000

export const DEFAULT_SKILL_RATING = 500
