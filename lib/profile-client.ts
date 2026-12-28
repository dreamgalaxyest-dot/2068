'use client'

import { useEffect } from 'react'
import useSWR, { mutate as globalMutate } from 'swr'

export type ClientProfile = {
  userId?: string
  tag: string
  displayName: string
  region: string
  mainGame: string
  bio: string
  city: string
  state: string
  hometown: string
  twitch: string
  youtube: string
  avatar: string
  email?: string
}

export const PROFILE_KEY = '/api/user/profile'
export const PROFILE_UPDATED_EVENT = 'dg:profile-updated'

async function fetchProfile(url: string): Promise<ClientProfile | null> {
  const res = await fetch(url, { cache: 'no-store' })
  if (res.status === 401) return null
  const json = await res.json().catch(() => null)
  if (!res.ok || !json) throw new Error(json?.error ?? 'Could not load profile')
  return (json.profile ?? json) as ClientProfile
}

/** Saved City, State (e.g. "Chicago, IL"), or the stored hometown when only that is set. */
export function hometownOf(profile: Partial<ClientProfile> | null | undefined): string {
  if (!profile) return ''
  const cityState = [profile.city, profile.state].map((part) => (part ?? '').trim()).filter(Boolean).join(', ')
  return cityState || (profile.hometown ?? '').trim()
}

/** Tells every profile consumer on the page that the profile changed, with no reload needed. */
export async function broadcastProfileUpdate() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT))
  await globalMutate(PROFILE_KEY).catch(() => undefined)
}

/** Shared live profile state: matchmaking, hometown banners and schedule widgets all read this hook. */
export function useProfile() {
  const { data, error, isLoading, mutate } = useSWR<ClientProfile | null>(PROFILE_KEY, fetchProfile, {
    refreshInterval: 20_000,
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  })

  useEffect(() => {
    const onUpdate = () => void mutate()
    window.addEventListener(PROFILE_UPDATED_EVENT, onUpdate)
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onUpdate)
  }, [mutate])

  return { profile: data ?? null, hometown: hometownOf(data), error, isLoading, refresh: mutate }
}
