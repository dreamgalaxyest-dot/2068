'use client'

import useSWR, { SWRConfig } from 'swr'
import type { QueueSnapshot } from '@/lib/queue'

const QUEUE_KEY = '/api/queue'
const PRESENCE_KEY = '/api/presence'
const EMPTY: QueueSnapshot = { counts: { team: 0, duel: 0 }, entries: [], mine: null, matchId: null }

async function fetchQueue(url: string): Promise<QueueSnapshot> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error('Queue request failed')
  return res.json()
}

async function fetchPresence(url: string): Promise<{ online: number }> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error('Presence request failed')
  return res.json()
}

/** Seeds the shared SWR cache with the server snapshot so every consumer starts from the same numbers. */
export function QueueProvider({
  initial,
  initialOnline = 0,
  children,
}: {
  initial: QueueSnapshot
  initialOnline?: number
  children: React.ReactNode
}) {
  return (
    <SWRConfig value={{ fallback: { [QUEUE_KEY]: initial, [PRESENCE_KEY]: { online: initialOnline } } }}>
      {children}
    </SWRConfig>
  )
}

/**
 * The single global real-time source for queue + presence. The header live counter, the matchmaking radar,
 * the queue card and the radar blips all read this one hook, backed by the server-synced queue snapshot and
 * the global online presence channel.
 */
export function useQueue() {
  const { data, mutate } = useSWR<QueueSnapshot>(QUEUE_KEY, fetchQueue, {
    refreshInterval: 3000,
    keepPreviousData: true,
    revalidateOnFocus: true,
  })
  const { data: presence } = useSWR<{ online: number }>(PRESENCE_KEY, fetchPresence, {
    refreshInterval: 3000,
    keepPreviousData: true,
    revalidateOnFocus: true,
  })
  const snapshot = data ?? EMPTY
  return {
    snapshot,
    total: snapshot.counts.team + snapshot.counts.duel,
    online: presence?.online ?? 0,
    refresh: mutate,
  }
}
