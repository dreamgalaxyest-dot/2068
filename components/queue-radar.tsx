'use client'

import { useQueue } from '@/components/queue-provider'

/** Deterministic point inside the radar circle for each searching player. */
function blipPosition(userId: string, index: number, total: number) {
  let hash = 0
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) >>> 0
  const angle = total <= 1 ? 0.6 : (index / total) * Math.PI * 2 + (hash % 360) * 0.001
  const radius = 22 + (hash % 26)
  return { left: `${50 + Math.cos(angle) * radius}%`, top: `${50 + Math.sin(angle) * radius}%` }
}

/**
 * Live queue radar. The counts and blips read from the one shared real-time queue snapshot (the same
 * channel as the matchmaking card and the header), so every searching player sees every other player
 * at once. Duel blips are cyan, team blips are gold.
 */
export function QueueRadar() {
  const { snapshot, total } = useQueue()
  const rows = [
    { label: 'Team queue', value: snapshot.counts.team },
    { label: '1v1 duel queue', value: snapshot.counts.duel },
  ]
  const entries = snapshot.entries ?? []

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative size-24 shrink-0 overflow-hidden rounded-full border border-success/40" aria-hidden="true">
        <div className="radar-sweep absolute inset-0" />
        <div className="absolute inset-4 rounded-full border border-success/25" />
        <div className="absolute inset-9 rounded-full border border-success/25" />
        <span className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-success" />
        {entries.map((entry, index) => (
          <span
            key={entry.userId}
            title={`${entry.tag}${entry.region ? ` · ${entry.region}` : ''}`}
            className={`absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_8px] ${
              entry.mode === 'duel' ? 'bg-cyan-300 shadow-cyan-400/80' : 'bg-gold shadow-gold/80'
            }`}
            style={blipPosition(entry.userId, index, entries.length)}
          />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-display text-4xl font-bold text-success tabular-nums">{total.toLocaleString('en-US')}</p>
        <p className="text-sm text-muted-foreground">{total === 1 ? 'player searching' : 'players searching'}</p>
        <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
          {rows.map((r) => (
            <div key={r.label} className="flex gap-2">
              <dt>{r.label}</dt>
              <dd className="font-semibold text-foreground tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>
        {entries.length > 0 ? (
          <p className="mt-1 truncate text-xs text-muted-foreground">
            Searching now: {entries.slice(0, 4).map((e) => e.tag).join(', ')}
            {entries.length > 4 ? ` +${entries.length - 4} more` : ''}
          </p>
        ) : null}
      </div>
    </div>
  )
}
