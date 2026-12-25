'use client'

import useSWR from 'swr'

const fetcher = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error('presence'))))

export function PresenceRadar() {
  const { data } = useSWR<{ online: number }>('/api/presence', fetcher, { refreshInterval: 20_000, shouldRetryOnError: false })
  if (!data) return null
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <span className="relative flex size-2.5" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
        <span className="relative inline-flex size-2.5 rounded-full bg-success" />
      </span>
      <span className="tabular-nums">{data.online.toLocaleString('en-US')}</span> {data.online === 1 ? 'player' : 'players'} online now
    </p>
  )
}
