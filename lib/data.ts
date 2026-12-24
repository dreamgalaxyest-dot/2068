import type { OfficialTier } from '@/lib/tiers'
import { OFFICIAL_TIERS } from '@/lib/tiers'

/**
 * Official rank tiers and ranking helpers. Points = SR (skill) + BR (backer), starting at 0.
 * Kept separate from lib/tiers.ts so client components can import pure display data.
 */
export type RankTier = OfficialTier

export const rankTiers: { tier: RankTier; min: number }[] = [
  { tier: 'Bronze', min: 0 },
  { tier: 'Silver', min: 1100 },
  { tier: 'Gold', min: 1500 },
  { tier: 'Platinum', min: 1900 },
  { tier: 'Diamond', min: 2300 },
  { tier: 'Nebula', min: 2700 },
  { tier: 'Supernova', min: 3100 },
]

export function tierForRating(rating: number): RankTier {
  let current: RankTier = rankTiers[0].tier
  for (const t of rankTiers) if (rating >= t.min) current = t.tier
  return current
}

export function tierProgress(rating: number): { tier: RankTier; next: RankTier | null; nextAt: number | null; pct: number } {
  const tier = tierForRating(rating)
  const index = rankTiers.findIndex((t) => t.tier === tier)
  const current = rankTiers[index]
  const next = rankTiers[index + 1] ?? null
  if (!next) return { tier, next: null, nextAt: null, pct: 100 }
  const pct = Math.max(0, Math.min(100, Math.round(((rating - current.min) / (next.min - current.min)) * 100)))
  return { tier, next: next.tier, nextAt: next.min, pct }
}

export type LeaderboardEntry = {
  userId: string
  tag: string
  region: string
  rating: number
  rank: RankTier
}

export type MatchResult = {
  id: string
  opponent: string
  label?: string | null
  result: 'W' | 'L'
  score: string
  ratingChange?: number
  playedAt: string
}

export type BracketMatch = {
  id: string
  eventId: string
  round: number
  position: number
  label: string | null
  status: 'pending' | 'ready' | 'live' | 'complete'
  playerA: { id: string; tag: string } | null
  playerB: { id: string; tag: string } | null
  scoreA: number | null
  scoreB: number | null
  winnerId: string | null
  canReport?: boolean
  verificationStatus?: string | null
}

export type Campaign = {
  id: string
  title: string
  game: string
  host: string
  description: string
  stakes: string
  goal: number
  raised: number
  backers: number
  daysLeft: number
  status: string
}

export const OFFICIAL_TIER_NAMES = OFFICIAL_TIERS.map((t) => t.tier)
