'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { Check, X } from 'lucide-react'
import type { MatchTicketData } from '@/components/matches/DGMatchTicket'
import { cn } from '@/lib/utils'

const fetcher = (url: string) =>
  fetch(url).then((res) => (res.ok ? res.json() : { tickets: [] })) as Promise<{ tickets?: MatchTicketData[] }>

type Filter = 'all' | 'won' | 'lost'

export function PlayerRecord({ userId }: { userId: string }) {
  const { data, isLoading } = useSWR('/api/matches/tickets?mine=1&status=settled', fetcher)
  const [filter, setFilter] = useState<Filter>('all')

  const rows = useMemo(
    () =>
      (data?.tickets ?? [])
        .filter((t) => Boolean(t.winner_id))
        .map((t) => {
          const mine = t.player1_id === userId
          return {
            id: t.id,
            won: t.winner_id === userId,
            game: t.game_title,
            opponent: (mine ? t.player2_gamertag : t.player1_gamertag) ?? 'Unknown',
            code: t.ticket_code,
            date: t.scheduled_date ?? null,
          }
        }),
    [data, userId],
  )
  const wins = rows.filter((r) => r.won).length
  const losses = rows.length - wins
  const shown = rows.filter((r) => filter === 'all' || (filter === 'won' ? r.won : !r.won))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-success">{wins} wins</span> ·{' '}
          <span className="font-semibold text-destructive">{losses} losses</span>
        </p>
        <div role="group" aria-label="Filter tickets" className="flex gap-2">
          {(['all', 'won', 'lost'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                filter === f ? 'bg-primary text-primary-foreground' : 'bg-secondary/60 hover:bg-secondary',
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading your record...</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No graded tickets here yet. Finished matches show up with a result mark.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl border border-border bg-secondary/40 px-3 py-2">
              {r.won ? (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
                  <Check className="size-5" aria-hidden="true" />
                  <span className="sr-only">Win</span>
                </span>
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                  <X className="size-5" aria-hidden="true" />
                  <span className="sr-only">Loss</span>
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {r.game} <span className="font-normal text-muted-foreground">vs {r.opponent}</span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {r.code}
                  {r.date ? ` · ${new Date(r.date).toLocaleDateString()}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
