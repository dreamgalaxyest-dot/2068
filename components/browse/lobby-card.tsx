import Link from 'next/link'
import { formatDollars } from '@/lib/progression'
import type { Lobby } from '@/lib/browse'
import { cn } from '@/lib/utils'

export function backingRangeLabel(minCents: number, maxCents: number | null) {
  const min = minCents > 0 ? formatDollars(minCents) : '$0'
  return maxCents === null ? `${min} and up, no cap` : `${min} to ${formatDollars(maxCents)}`
}

export function LobbyCard({ lobby }: { lobby: Lobby }) {
  const isLive = lobby.status === 'live'
  const filled = lobby.players.length
  return (
    <Link
      href={`/matches/${lobby.id}`}
      className="group flex h-full flex-col gap-4 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-balance">{lobby.title}</h3>
          <p className="truncate text-sm text-muted-foreground">
            {lobby.game} &middot; hosted by {lobby.hostName}
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium',
            isLive ? 'border-destructive/30 bg-destructive/15 text-destructive' : 'border-border bg-muted text-muted-foreground',
          )}
        >
          {isLive ? 'Live' : lobby.status === 'funded' ? 'Ready' : 'Open'}
        </span>
      </div>

      <dl className="mt-auto grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Players</dt>
          <dd className="font-medium tabular-nums">
            {filled} of {lobby.playerTarget}
            {!isLive && lobby.openSlots > 0 ? <span className="text-success"> &middot; {lobby.openSlots} open</span> : null}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Backing</dt>
          <dd className="font-medium">{backingRangeLabel(lobby.minBackingCents, lobby.maxBackingCents)}</dd>
        </div>
      </dl>
    </Link>
  )
}
