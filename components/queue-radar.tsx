'use client'

import { useQueue } from '@/components/queue-provider'

/** Live queue numbers from the same shared snapshot the header badge reads. */
export function QueueRadar() {
  const { snapshot, total } = useQueue()
  const rows = [
    { label: 'Team queue', value: snapshot.counts.team },
    { label: '1v1 duel queue', value: snapshot.counts.duel },
  ]

  return (
    <div className="flex items-center gap-5">
      <div className="relative size-24 shrink-0 overflow-hidden rounded-full border border-success/40" aria-hidden="true">
        <div className="radar-sweep absolute inset-0" />
        <div className="absolute inset-4 rounded-full border border-success/25" />
        <div className="absolute inset-9 rounded-full border border-success/25" />
        <span className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-success" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-display text-4xl font-bold text-success tabular-nums">{total.toLocaleString('en-US')}</p>
        <p className="text-sm text-muted-foreground">{total === 1 ? 'player searching' : 'players searching'}</p>
        <dl className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
          {rows.map((r) => (
            <div key={r.label} className="flex gap-2">
              <dt>{r.label}</dt>
              <dd className="font-semibold text-foreground tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
