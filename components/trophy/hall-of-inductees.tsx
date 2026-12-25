'use client'

import { useMemo, useState } from 'react'
import { Search, Trophy } from 'lucide-react'
import { cn } from '@/lib/utils'

export type InducteeRow = { userId: string; plaqueKey: string; gamertag: string; awardedAt: string }

const PLAQUE_LABEL: Record<string, string> = {
  silver_nova_plaque: 'Silver Nova Plaque',
  supernova_gold_plaque: 'Supernova Gold Plaque',
}

export function HallOfInductees({ inductees }: { inductees: InducteeRow[] }) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return inductees
    return inductees.filter((i) => i.gamertag.toLowerCase().includes(q) || (PLAQUE_LABEL[i.plaqueKey] ?? '').toLowerCase().includes(q))
  }, [inductees, query])

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search inductees by gamertag or plaque"
          aria-label="Search the Hall of Inductees"
          className="h-11 w-full rounded-xl border border-border bg-background/60 pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </div>
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {inductees.length === 0 ? 'No one has earned a plaque yet. The first inductee will appear here.' : 'No inductees match that search.'}
        </p>
      ) : (
        <ul className="flex max-h-96 flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card/60" aria-label="Hall of Inductees">
          {filtered.map((i) => {
            const gold = i.plaqueKey === 'supernova_gold_plaque'
            return (
              <li key={`${i.userId}-${i.plaqueKey}`} className="flex items-center gap-3 px-4 py-3">
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', gold ? 'bg-gold/20 text-gold' : 'bg-white/10 text-foreground')}>
                  <Trophy className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{i.gamertag}</p>
                  <p className="text-xs text-muted-foreground">{PLAQUE_LABEL[i.plaqueKey] ?? i.plaqueKey}</p>
                </div>
                <time dateTime={i.awardedAt} className="shrink-0 text-xs text-muted-foreground">
                  {new Date(i.awardedAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}
                </time>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
