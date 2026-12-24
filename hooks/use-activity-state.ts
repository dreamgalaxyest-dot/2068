'use client'

import { useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { useQueue } from '@/components/queue-provider'
import type { UserActivityState } from '@/lib/tiers'

let broadcasting = false
const listeners = new Set<() => void>()

/** The live stage calls this while a broadcast is on screen, so popups stay away from a streamer. */
export function setBroadcasting(next: boolean) {
  if (broadcasting === next) return
  broadcasting = next
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const useBroadcasting = () =>
  useSyncExternalStore(
    subscribe,
    () => broadcasting,
    () => false,
  )

/**
 * What the player is doing right now. Anything other than IDLE suppresses mandatory backing popups:
 * a live broadcast, the Go Live studio, a match lobby, or a spot in the matchmaking queue.
 */
export function useActivityState(): UserActivityState {
  const pathname = usePathname() ?? ''
  const { snapshot } = useQueue()
  const live = useBroadcasting()
  if (live || pathname === '/go-live' || pathname.startsWith('/go-live/')) return 'GOING_LIVE'
  if (pathname.startsWith('/lobby/')) return 'IN_MATCH'
  if (snapshot.mine) return 'MATCHMAKING_QUEUE'
  return 'IDLE'
}
