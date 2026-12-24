/** Extra-backing (crowd loans) terms and shared formatting helpers. Safe on client and server. */

export type MatchFormatKey = '1v1' | 'solo' | 'team'

/** Player slots per match format. */
export const FORMAT_PLAYERS: Record<string, { min: number; max: number }> = {
  '1v1': { min: 2, max: 2 },
  solo: { min: 1, max: 1 },
  team: { min: 2, max: 10 },
}

/** Max interest (interest cap) a backer may charge, by the backed player's tier. */
const INTEREST_CAP_BY_TIER: Record<string, number> = {
  Bronze: 10,
  Silver: 12,
  Gold: 15,
  Platinum: 18,
  Diamond: 22,
  Nebula: 26,
  Supernova: 30,
}

export function interestCapFor(tier: string | null | undefined): number {
  return INTEREST_CAP_BY_TIER[tier ?? ''] ?? INTEREST_CAP_BY_TIER.Bronze
}

/** Offer share options in cents (percentage share of future winnings the backer receives). */
export const EXTRA_SHARE_OPTIONS_CENTS = [1000, 2000, 3000, 4000, 5000]
export const PAYBACK_DAYS_MIN = 3
export const PAYBACK_DAYS_MAX = 30
export const PAYBACK_DAYS_DEFAULT = 7
export const OFFER_EXPIRY_DAYS = 3

export function daysUntil(iso: string | Date | null | undefined): number {
  if (!iso) return 0
  const target = new Date(iso).getTime()
  if (Number.isNaN(target)) return 0
  const today = new Date()
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const end = Date.UTC(new Date(target).getUTCFullYear(), new Date(target).getUTCMonth(), new Date(target).getUTCDate())
  return Math.round((end - start) / 86_400_000)
}

export function formatDueDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
