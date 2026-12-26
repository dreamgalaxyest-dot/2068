import Image from 'next/image'
import { Coins, Eye, Swords } from 'lucide-react'
import type { RankTier } from '@/lib/data'
import { FullscreenToggle } from './fullscreen-toggle'
import { cn } from '@/lib/utils'

const TIER_STYLE: Record<RankTier, string> = {
  Bronze: 'text-amber-500 border-amber-500/50',
  Silver: 'text-slate-200 border-slate-300/50',
  Gold: 'text-yellow-300 border-yellow-300/60',
  Platinum: 'text-cyan-100 border-cyan-200/60',
  Diamond: 'text-sky-300 border-sky-300/60',
  Nebula: 'text-violet-300 border-violet-400/60',
  Supernova: 'text-fuchsia-300 border-fuchsia-400/70',
}

export type ArenaHudData = {
  tier?: RankTier | null
  purseCents?: number
  matchCount?: number
  viewers?: number
  live?: boolean
  broadcaster?: string
  modeLabel?: string
}

const cb = (cents: number) => `${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CB`

/** Deep-space backdrop: nebula wash, drifting starfield and the arena artwork, all behind the stream. */
export function CosmicBackdrop({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-[#040712]', className)}>
      <Image src="/galaxy-arena.png" alt="" fill sizes="100vw" className="object-cover opacity-30" />
      <div className="cosmic-nebula absolute inset-0" />
      <div className="cosmic-stars absolute inset-0" />
      <div className="cosmic-stars cosmic-stars-far absolute inset-0" />
    </div>
  )
}

/** Circular DreamGalaxyEst logo with a slow pulsing cosmic halo. */
export function DgGlowLogo({ className }: { className?: string }) {
  return (
    <div className={cn('cosmic-logo relative size-14 shrink-0 rounded-full', className)}>
      <Image
        src="/images/dg-logo.jpg"
        alt="DreamGalaxyEst DG galaxy logo"
        width={112}
        height={112}
        className="size-full rounded-full object-cover ring-2 ring-[#22d3ee]/70"
      />
    </div>
  )
}

export function ArenaBadges({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      <span className="flex items-center gap-1.5 rounded-full border border-violet-400/50 bg-violet-500/15 px-2.5 py-1 text-[0.7rem] font-bold tracking-wide text-violet-200 backdrop-blur-md">
        <Swords className="size-3" aria-hidden />
        #BR Bragging Rights
      </span>
      <span className="flex items-center gap-1.5 rounded-full border border-[#22d3ee]/50 bg-[#22d3ee]/10 px-2.5 py-1 text-[0.7rem] font-bold tracking-wide text-[#22d3ee] backdrop-blur-md">
        <span className="size-1.5 animate-pulse rounded-full bg-[#22d3ee]" aria-hidden />
        #CloutBook Live
      </span>
    </div>
  )
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-[#22d3ee]/25 bg-white/5 px-4 py-3 backdrop-blur-xl">
      <span className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">{label}</span>
      <span className="text-lg font-bold tabular-nums text-white">{children}</span>
    </div>
  )
}

/** Glassmorphic side HUD. Desktop and tablet only; phones get the full-bleed stream. */
export function ArenaHud({ side, data, className }: { side: 'left' | 'right'; data: ArenaHudData; className?: string }) {
  return (
    <aside
      aria-label={side === 'left' ? 'Live match telemetry' : 'Broadcaster status'}
      className={cn('hidden w-56 shrink-0 flex-col gap-3 md:flex xl:w-64', className)}
    >
      {side === 'left' ? (
        <>
          <div className="flex items-center gap-2 rounded-2xl border border-violet-400/30 bg-white/5 px-4 py-3 backdrop-blur-xl">
            <span className={cn('size-2.5 rounded-full', data.live ? 'animate-pulse bg-red-500' : 'bg-zinc-500')} aria-hidden />
            <span className="text-xs font-bold tracking-widest text-white">{data.live ? 'LIVE' : 'OFFLINE'}</span>
            {data.modeLabel ? <span className="ml-auto text-[0.65rem] text-zinc-400">{data.modeLabel}</span> : null}
          </div>
          <Stat label="Live matches backed">{data.matchCount ?? 0}</Stat>
          <div
            className="flex flex-col gap-1 rounded-2xl border border-[#22d3ee]/40 bg-[#22d3ee]/10 px-4 py-3 backdrop-blur-xl"
            aria-live="polite"
          >
            <span className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-widest text-[#22d3ee]">
              <Coins className="size-3.5" aria-hidden />
              CloutBucks purse
            </span>
            <span className="cosmic-ticker text-xl font-black tabular-nums text-white">{cb(data.purseCents ?? 0)}</span>
            <span className="text-[0.65rem] text-zinc-400">Backing this broadcaster right now</span>
          </div>
          <ArenaBadges className="flex-col items-start" />
        </>
      ) : (
        <>
          {data.broadcaster ? <Stat label="Broadcaster">{data.broadcaster}</Stat> : null}
          {data.tier ? (
            <div className={cn('flex flex-col gap-1 rounded-2xl border bg-white/5 px-4 py-3 backdrop-blur-xl', TIER_STYLE[data.tier])}>
              <span className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">Broadcaster tier</span>
              <span className="text-lg font-black">{data.tier}</span>
            </div>
          ) : null}
          {data.viewers !== undefined ? (
            <div className="flex flex-col gap-1 rounded-2xl border border-violet-400/30 bg-white/5 px-4 py-3 backdrop-blur-xl" aria-live="polite">
              <span className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
                <Eye className="size-3.5" aria-hidden />
                Watching
              </span>
              <span className="text-lg font-bold tabular-nums text-white">{data.viewers.toLocaleString()}</span>
            </div>
          ) : null}
        </>
      )}
    </aside>
  )
}

/** Vertical 9:16 broadcast frame with cyan and violet energy borders and the pulsing DG logo. */
export function CosmicFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('relative w-full md:aspect-[9/16] md:max-w-[26rem] md:p-[3px]', 'md:cosmic-frame', className)}>
      <DgGlowLogo className="absolute -top-7 left-1/2 z-30 hidden -translate-x-1/2 md:block" />
      <div className="relative size-full overflow-hidden md:rounded-[1.75rem]">{children}</div>
    </div>
  )
}

/**
 * Full cosmic stage: backdrop, side HUDs and the framed stream. With `fullscreen` it shows a full screen
 * button and, while active, drops the HUDs and padding so the stream fills the screen.
 */
export function CosmicArena({
  children,
  data,
  className,
  fullscreen,
}: {
  children: React.ReactNode
  data: ArenaHudData
  className?: string
  fullscreen?: { active: boolean; onToggle: () => void }
}) {
  const theater = !!fullscreen?.active
  return (
    <div
      className={cn(
        'relative isolate flex w-full flex-1 items-center justify-center overflow-hidden bg-[#040712] md:px-6 md:py-12',
        theater && 'min-h-0 md:p-0',
        className,
      )}
    >
      <CosmicBackdrop />
      <div className={cn('flex w-full items-center justify-center gap-6', theater && 'h-full')}>
        <ArenaHud side="left" data={data} className={theater ? 'md:hidden' : undefined} />
        <CosmicFrame className={cn(theater && 'h-full md:aspect-auto md:w-full md:max-w-none md:p-0')}>
          {children}
          {fullscreen ? (
            <FullscreenToggle active={fullscreen.active} onToggle={fullscreen.onToggle} className="absolute top-3 right-3 z-40" />
          ) : null}
        </CosmicFrame>
        <ArenaHud side="right" data={data} className={theater ? 'md:hidden' : undefined} />
      </div>
    </div>
  )
}
