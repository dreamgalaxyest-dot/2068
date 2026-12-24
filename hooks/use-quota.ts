'use client'

import useSWR, { mutate } from 'swr'
import type { MembershipStatus } from '@/lib/tiers'

export type QuotaView = {
  membershipStatus: MembershipStatus
  freeTrialExpired: boolean
  quotaApplies: boolean
  tier: string
  tierRank: number
  uniquePlayersBackedToday: number
  totalDollarsBackedToday: number
  higherTierBacksToday: number
  volumeComplete: boolean
  higherTierRequired: boolean
  higherTierComplete: boolean
  isDailyQuotaComplete: boolean
  resetsInSeconds: number
}

export const QUOTA_KEY = '/api/quota'

async function fetchQuota(url: string): Promise<QuotaView | null> {
  const res = await fetch(url, { cache: 'no-store' })
  if (res.status === 401) return null
  if (!res.ok) throw new Error('Could not load your daily quota.')
  return res.json()
}

/** Today's backing quota for the signed-in viewer. `null` data means signed out. */
export function useQuota(enabled = true) {
  const { data, isLoading, mutate: refresh } = useSWR<QuotaView | null>(enabled ? QUOTA_KEY : null, fetchQuota, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
    keepPreviousData: true,
  })
  return { quota: data ?? null, isLoading, refresh }
}

/** Call after a successful back so every tracker and popup updates at once. */
export const refreshQuota = () => mutate(QUOTA_KEY)
