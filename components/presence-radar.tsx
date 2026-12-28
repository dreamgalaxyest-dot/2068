'use client'

import { useQueue } from '@/components/queue-provider'

/**
 * Global live presence readout. It reads the same server-synced presence channel as the header counter,
 * so both always show the same number of signed-in players online right now.
 */
export function PresenceRadar() {
  const { online } = useQueue()
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <span className="relative flex size-2.5" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
        <span className="relative inline-flex size-2.5 rounded-full bg-success" />
      </span>
      <span className="tabular-nums">{online.toLocaleString('en-US')}</span> {online === 1 ? 'player' : 'players'} online now
    </p>
  )
}
