'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Trophy, X } from 'lucide-react'
import { BackPlayerControl } from '@/components/quota/back-player-control'
import { DailyQuotaTracker } from '@/components/quota/daily-quota-tracker'

type PlayerCard = {
  found: boolean
  handle: string
  avatar?: string
  mainGame?: string
  sr?: number
  tier?: string
  tierRank?: number
  minCents?: number
  userId?: string
  wins?: number
  losses?: number
  position?: number | null
  error?: string
  matches?: { id: string; opponent: string; label: string; result: 'W' | 'L'; score: string; ratingChange?: number; playedAt: string }[]
}

const fetcher = (url: string) => fetch(url).then((r) => r.json() as Promise<PlayerCard>)

/**
 * Bottom sheet that sits over the live video without pausing it. Rendered above the full-screen stage
 * (z-[70]) and closed by the X, the backdrop, or Escape.
 */
export function PlayerProfileSheet({ handle, onClose, matchId }: { handle: string | null; onClose: () => void; matchId?: string }) {
  const { data, isLoading } = useSWR<PlayerCard>(handle ? `/api/players/${encodeURIComponent(handle)}` : null, fetcher)

  useEffect(() => {
    if (!handle) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handle, onClose])

  if (!handle) return null
  const matches = data?.matches ?? []

  return (
    <div className="fixed inset-0 z-[70] flex items-end" data-no-swipe>
      <button type="button" aria-label="Close player profile" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${handle} player profile`}
        className="relative max-h-[75dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border-t border-white/15 bg-zinc-950 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-white shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {data?.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={data.avatar} alt="" className="size-14 shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-black text-primary-foreground" aria-hidden>
                {handle[0]?.toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold">{data?.handle ?? handle}</h2>
              <p className="text-sm text-zinc-300">{data?.found ? `${data.tier} tier${data.mainGame ? ` · ${data.mainGame}` : ''}` : 'Player'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        {isLoading ? (
          <p className="mt-6 text-sm text-zinc-300" role="status">Loading player…</p>
        ) : data?.found ? (
          <>
            <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
              <Stat label="SR" value={String(data.sr ?? 1500)} />
              <Stat label="Global rank" value={data.position ? `#${data.position}` : 'Unranked'} />
              <Stat label="W / L" value={`${data.wins ?? 0} / ${data.losses ?? 0}`} />
            </dl>

            {data.minCents ? (
              <p className="mt-3 text-center text-xs text-zinc-300">
                {data.tier} (rank {data.tierRank ?? 1}) · minimum back{' '}
                <strong className="text-white">${(data.minCents / 100).toFixed(data.minCents % 100 === 0 ? 0 : 2)}</strong>
              </p>
            ) : null}

            {matchId && data.userId && data.minCents ? (
              <BackPlayerControl matchId={matchId} backedUserId={data.userId} handle={data.handle} tier={data.tier ?? 'Bronze'} minCents={data.minCents} />
            ) : null}
            <DailyQuotaTracker tone="dark" className="mt-4" higherTierHref="/matchmaking?higher=1" />

            <h3 className="mt-6 flex items-center gap-2 text-sm font-bold text-zinc-100">
              <Trophy className="size-4 text-primary" aria-hidden />
              Last {Math.max(matches.length, 5)} matches
            </h3>
            {matches.length ? (
              <ul className="mt-2 flex flex-col gap-2">
                {matches.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
                    <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${m.result === 'W' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                      {m.result}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{m.label}</span>
                      <span className="block truncate text-xs text-zinc-300">vs {m.opponent} · {m.playedAt}</span>
                    </span>
                    <span className="text-right text-xs tabular-nums text-zinc-200">
                      <span className="block font-bold">{m.score}</span>
                      {typeof m.ratingChange === 'number' && <span className="block">{m.ratingChange > 0 ? '+' : ''}{m.ratingChange} SR</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 rounded-xl bg-white/5 px-3 py-3 text-sm text-zinc-300">No verified matches yet.</p>
            )}
            <Link href="/profile" className="mt-5 flex h-11 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
              View Full Profile
            </Link>
          </>
        ) : (
          <p className="mt-6 rounded-xl bg-white/5 px-3 py-3 text-sm text-zinc-300">
            {data?.error ?? `${handle} has no ranked record on DreamGalaxyEst yet.`}
          </p>
        )}
      </section>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/5 px-2 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-zinc-300">{label}</dt>
      <dd className="mt-1 text-lg font-black tabular-nums">{value}</dd>
    </div>
  )
}
