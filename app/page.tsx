import Image from 'next/image'
import Link from 'next/link'
import { Coins, Crown, Radar, Swords, Trophy, Video } from 'lucide-react'
import { CommandCard } from '@/components/command-card'
import { HomeGameVotes } from '@/components/home-game-votes'
import { DailyLeaders } from '@/components/predictions/daily-leaders'
import { DailyQuotaTracker } from '@/components/quota/daily-quota-tracker'
import { QueueRadar } from '@/components/queue-radar'
import { RankBadge } from '@/components/rank-badge'
import { RankProgress } from '@/components/rank-widgets'
import { StatusPill } from '@/components/panel'
import { getWalletView } from '@/lib/arena/wallet-view'
import { getBracketWithFallback } from '@/lib/bracket'
import { rankTiers } from '@/lib/data'
import { listEvents } from '@/lib/events'
import { formatCents } from '@/lib/fintech/money'
import { listScheduledMatches } from '@/lib/scheduled-matches'
import { getViewer } from '@/lib/viewer'

export default async function CosmicArenaPage() {
  const [viewer, events, matches] = await Promise.all([
    getViewer().catch(() => null),
    listEvents().catch(() => []),
    listScheduledMatches(['crowdfunding', 'funded', 'live']).catch(() => []),
  ])
  const live = events.find((e) => e.status === 'live') ?? events[0] ?? null
  const [bracket, wallet] = await Promise.all([
    live ? getBracketWithFallback(live.id).catch(() => []) : Promise.resolve([]),
    viewer ? getWalletView(viewer.userId) : Promise.resolve(null),
  ])

  const bracketRows = bracket.filter((m) => m.status !== 'complete' && m.playerA && m.playerB).slice(0, 3)
  const purseCents = matches.reduce((sum, m) => sum + m.raisedCents + m.extraRaisedCents, 0)
  const liveMatches = matches.filter((m) => m.status === 'live').length

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <section className="glass-card relative isolate overflow-hidden rounded-3xl border-primary/30">
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#05060d]/90 via-[#05060d]/60 to-transparent" aria-hidden="true" />
        <div className="flex min-h-[26rem] flex-col justify-center gap-6 p-6 md:p-12 lg:max-w-2xl">
          <div className="flex items-center gap-3">
            {live ? <StatusPill status={live.status} /> : null}
            <p className="font-display text-xs font-semibold tracking-[0.3em] text-accent uppercase">
              {viewer ? `Welcome back, ${viewer.tag}` : 'The Cosmic Arena'}
            </p>
          </div>
          <h1 className="font-display text-4xl font-bold text-balance md:text-6xl">
            Enter the Universe of <span className="chrome-gold">DreamGalaxyEst</span>
          </h1>
          <p className="max-w-lg text-pretty text-muted-foreground">
            Back your favorite competitors, queue for ranked matches and broadcast your own games. Every verified result moves you up the seven tiers.
          </p>
          {viewer ? <DailyQuotaTracker tone="dark" className="max-w-lg" higherTierHref="/matchmaking?higher=1" /> : null}
          <div className="flex flex-wrap gap-3">
            <Link href="/crowdfund" className="neon-btn">
              <Coins className="size-4" aria-hidden="true" />
              Enter #CloutBook Arena
            </Link>
            <Link href="/matchmaking" data-tone="cyan" className="neon-btn">
              <Swords className="size-4" aria-hidden="true" />
              Matchmaking
            </Link>
            <Link href="/go-live" data-tone="green" className="neon-btn">
              <Video className="size-4" aria-hidden="true" />
              Go Live
            </Link>
          </div>
        </div>
      </section>

      <HomeGameVotes viewer={viewer} />

      <DailyLeaders limit={5} />

      <div className="grid gap-6 md:grid-cols-2">
        <CommandCard
          icon={Trophy}
          title="Live Brackets"
          description={live ? `${live.name} · ${live.format}` : 'No event is running right now.'}
          href="/tournaments"
          hrefLabel="Open brackets"
        >
          {bracketRows.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {bracketRows.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate font-medium">{m.playerA?.tag}</span>
                  <span className="shrink-0 text-xs font-semibold text-muted-foreground">{m.status === 'live' ? 'LIVE' : 'VS'}</span>
                  <span className="min-w-0 truncate text-right font-medium">{m.playerB?.tag}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Upcoming and live pairings will appear here as soon as a bracket is seeded.</p>
          )}
        </CommandCard>

        <CommandCard
          icon={Crown}
          title="7-Tier Rank Portal"
          description="Bronze to Supernova, one rating."
          href="/leaderboards"
          hrefLabel="View leaderboards"
        >
          {viewer ? (
            <RankProgress rating={viewer.totalPoints} tier={viewer.tier} position={viewer.position} />
          ) : (
            <div className="flex flex-col gap-3">
              <ul className="flex flex-wrap gap-2" aria-label="Rank tiers">
                {rankTiers.map((t) => (
                  <li key={t.tier}>
                    <RankBadge tier={t.tier} />
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">
                <Link href="/sign-in" className="font-semibold text-accent hover:underline">
                  Sign in
                </Link>{' '}
                to see your tier and progress.
              </p>
            </div>
          )}
        </CommandCard>

        <CommandCard
          icon={Radar}
          title="Matchmaking Radar"
          description="Live queue activity across ranked modes."
          href="/matchmaking"
          hrefLabel="Join the queue"
        >
          <QueueRadar />
        </CommandCard>

        <CommandCard
          icon={Coins}
          title="#CloutBook Purse Tracker"
          description="Backing in play across open matches."
          href="/crowdfund"
          hrefLabel="Back a match"
        >
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <dt className="text-xs text-muted-foreground">Purse in play</dt>
              <dd className="mt-1 font-display text-2xl font-bold text-gold tabular-nums">{formatCents(purseCents)}</dd>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <dt className="text-xs text-muted-foreground">Open matches</dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums">
                {matches.length}
                {liveMatches > 0 ? <span className="ml-2 text-xs font-semibold text-success">{liveMatches} live</span> : null}
              </dd>
            </div>
            {viewer ? (
              <>
                <div className="col-span-2 rounded-xl border border-white/10 bg-black/20 p-3">
                  <dt className="text-xs text-muted-foreground">Your backing held in escrow</dt>
                  <dd className="mt-1 font-display text-xl font-bold tabular-nums">{formatCents(wallet?.escrowLockedCents ?? 0)}</dd>
                </div>
                <div className="relative isolate col-span-2 overflow-hidden rounded-xl border border-white/10">
                  <Image
                    src="/images/cloutbucks-coins.jpg"
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 400px, 100vw"
                    className="-z-10 object-cover"
                  />
                  <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-background/90 via-background/70 to-background/20 p-3">
                    <div>
                      <dt className="text-xs text-muted-foreground">Your CloutBucks</dt>
                      <dd className="mt-1 font-display text-xl font-bold tabular-nums">
                        {((wallet?.cloutbucksCents ?? 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </dd>
                    </div>
                    <Link href="/profile" className="text-xs font-semibold text-primary hover:underline">
                      Convert points
                    </Link>
                  </div>
                </div>
              </>
            ) : null}
          </dl>
        </CommandCard>
      </div>
    </div>
  )
}
