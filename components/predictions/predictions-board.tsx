'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Clock, Coins, Loader2, Lock, Radio, Target, XCircle } from 'lucide-react'
import { formatTierMinimumCb } from '@/lib/tiers'
import {
  MAX_PREDICTION_STAKE_CB,
  PREDICTION_SPORTS,
  pickRewards,
  type PredictionGameView,
  type PredictionPickView,
  type PredictionSport,
} from '@/lib/predictions/types'
import { cn } from '@/lib/utils'

type Tab = 'all' | PredictionSport | 'mine'

const statusLabel = (g: PredictionGameView) => {
  if (g.status === 'IN_PROGRESS') return g.clock ? `${g.statusDetail || 'Live'} · ${g.clock}` : g.statusDetail || 'Live'
  if (g.status === 'FINAL') return 'Final'
  if (g.status === 'PRE') return 'Upcoming'
  return g.statusDetail || g.status
}

function TeamLogo({ src, name }: { src: string | null; name: string }) {
  if (!src) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-xs font-bold">
        {name.slice(0, 2).toUpperCase()}
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="size-10 shrink-0 rounded-full border border-border bg-secondary object-contain p-1" />
  )
}

function GameCard({
  game,
  myPick,
  signedIn,
  balanceCb,
  onDone,
}: {
  game: PredictionGameView
  myPick: PredictionPickView | undefined
  signedIn: boolean
  balanceCb: number
  onDone: () => void
}) {
  const router = useRouter()
  const [stake, setStake] = useState('0')
  const [pending, setPending] = useState<'home' | 'away' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pickType: 'pre' | 'live' = game.status === 'IN_PROGRESS' ? 'live' : 'pre'
  const balanceFloor = Math.min(MAX_PREDICTION_STAKE_CB, Math.max(0, Math.floor(balanceCb)))
  const stakeNumber = Math.max(0, Math.floor(Number(stake) || 0))
  const stakeTooHigh = signedIn && stakeNumber > balanceFloor
  const preview = pickRewards(stakeNumber, pickType)
  const live = game.status === 'IN_PROGRESS'
  const locked = game.locked || game.status === 'FINAL' || game.status === 'POSTPONED' || game.status === 'CANCELED'
  const kickoff = new Date(game.startTime).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

  async function pick(side: 'home' | 'away') {
    if (!signedIn) {
      router.push('/sign-in?next=/predictions')
      return
    }
    if (stakeTooHigh) {
      setError(`Your CloutBucks balance covers ${balanceFloor.toLocaleString('en-US')} CB. Lower the stake.`)
      return
    }
    setPending(side)
    setError(null)
    try {
      const res = await fetch('/api/predictions/picks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ gameId: game.id, side, stakeCb: stakeNumber }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string }
      if (!res.ok) {
        const message = typeof data.error === 'string' ? data.error : data.error?.message
        throw new Error(message ?? 'Could not save your pick.')
      }
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your pick.')
    } finally {
      setPending(null)
    }
  }

  return (
    <article className="glass-card flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-2">
          <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 font-semibold text-accent">{game.sport}</span>
          <span
            className={cn(
              'flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold',
              live
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : game.status === 'FINAL'
                  ? 'border-border bg-secondary/60 text-muted-foreground'
                  : 'border-success/40 bg-success/10 text-success',
            )}
          >
            {live ? <Radio className="size-3 animate-pulse" aria-hidden="true" /> : <Clock className="size-3" aria-hidden="true" />}
            {statusLabel(game)}
          </span>
        </span>
        <span className="text-muted-foreground">
          {game.status === 'PRE' ? kickoff : game.name}
        </span>
      </header>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <TeamLogo src={game.awayLogo} name={game.awayTeam} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{game.awayTeam}</p>
            <p className="text-[11px] text-muted-foreground">Team A</p>
          </div>
        </div>
        <div className="text-center">
          {game.status === 'PRE' ? (
            <span className="text-sm font-bold text-muted-foreground">VS</span>
          ) : (
            <span className="font-display text-2xl font-bold tabular-nums">
              {game.awayScore ?? 0} – {game.homeScore ?? 0}
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-2 text-right">
          <div className="min-w-0">
            <p className="truncate font-semibold">{game.homeTeam}</p>
            <p className="text-[11px] text-muted-foreground">Team B</p>
          </div>
          <TeamLogo src={game.homeLogo} name={game.homeTeam} />
        </div>
      </div>

      <div>
        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
          <span>
            {game.awayTeam} {game.awayPct}%
          </span>
          <span>
            Community pick · {game.totalPicks} {game.totalPicks === 1 ? 'pick' : 'picks'}
          </span>
          <span>
            {game.homePct}% {game.homeTeam}
          </span>
        </div>
        <div className="flex h-2 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
          <div className="bg-primary" style={{ width: `${game.awayPct}%` }} />
          <div className="bg-accent" style={{ width: `${game.homePct}%` }} />
        </div>
      </div>

      {myPick ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
          <span>
            Your pick: <strong>{myPick.sideLabel}</strong> · {myPick.stakeCb.toLocaleString('en-US')} CB staked
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-bold',
              myPick.status === 'CORRECT'
                ? 'bg-success/20 text-success'
                : myPick.status === 'INCORRECT'
                  ? 'bg-destructive/20 text-destructive'
                  : 'bg-secondary text-muted-foreground',
            )}
          >
            {myPick.status === 'CORRECT'
              ? `CORRECT +${myPick.srAwarded} SR · +${myPick.cbAwarded} CB`
              : myPick.status === 'INCORRECT'
                ? 'INCORRECT · 0 pts'
                : myPick.pickType === 'live'
                  ? 'LIVE · PENDING'
                  : 'PENDING'}
          </span>
        </div>
      ) : locked ? (
        <p className="flex items-center gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-sm text-muted-foreground">
          <Lock className="size-4" aria-hidden="true" />
          Picks are locked for this game.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>CloutBucks stake (free to earn, 0 CB allowed)</span>
              <input
                type="number"
                min={0}
                max={balanceFloor}
                step={1}
                value={stake}
                onChange={(e) => setStake(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                className="h-9 w-32 rounded-lg border border-input bg-secondary/60 px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              />
            </label>
            <p className="flex-1 text-xs text-pretty text-muted-foreground">
              Balance: <strong className="text-gold">{Math.floor(balanceCb).toLocaleString('en-US')} CB</strong> ·{' '}
              {pickType === 'pre' ? 'Pre-game pick' : 'Live pick (lower SR)'} · if correct:{' '}
              <strong className="text-success">
                +{preview.cbReward.toLocaleString('en-US')} CB &amp; +{preview.srReward} SR
              </strong>{' '}
              · if incorrect: <strong className="text-destructive">0 points</strong>
              {stakeNumber > 0 ? ' and the staked CB is lost' : ''}.
            </p>
          </div>
          {stakeTooHigh ? (
            <p role="alert" className="text-xs text-destructive">
              Your balance covers {balanceFloor.toLocaleString('en-US')} CB. Lower the stake to continue.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending !== null || stakeTooHigh}
              onClick={() => void pick('away')}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
            >
              {pending === 'away' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Target className="size-4" aria-hidden="true" />}
              Pick {game.awayTeam}
            </button>
            <button
              type="button"
              disabled={pending !== null || stakeTooHigh}
              onClick={() => void pick('home')}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-accent/50 bg-accent/15 px-3 text-sm font-bold text-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
            >
              {pending === 'home' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Target className="size-4" aria-hidden="true" />}
              Pick {game.homeTeam}
            </button>
          </div>
        </>
      )}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </article>
  )
}

/** Predictions board: sport tabs, matchup cards, stake + SR preview and My Daily Picks. */
export function PredictionsBoard({
  games,
  myPicks,
  balanceCb,
  signedIn,
  initialTab = 'all',
}: {
  games: PredictionGameView[]
  myPicks: PredictionPickView[]
  balanceCb: number
  signedIn: boolean
  initialTab?: Tab
}) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>(initialTab)

  const picksByGame = useMemo(() => new Map(myPicks.map((p) => [p.gameId, p])), [myPicks])
  // "All Live & Upcoming" and the sport tabs list only live and upcoming games. Graded picks live in My Daily Picks.
  const openGames = useMemo(() => games.filter((g) => g.status === 'IN_PROGRESS' || g.status === 'PRE'), [games])
  const filtered = useMemo(() => {
    if (tab === 'all') return openGames
    if (tab === 'mine') return games
    return openGames.filter((g) => g.sport === tab)
  }, [openGames, games, tab])

  const tabs: { id: Tab; label: string }[] = [
    { id: 'all', label: 'All Live & Upcoming' },
    ...PREDICTION_SPORTS.map((s) => ({ id: s as Tab, label: s })),
    { id: 'mine', label: 'My Daily Picks' },
  ]

  // Today = UTC day, the same reset window as the daily SR leaderboard.
  const now = new Date()
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const todayPicks = myPicks.filter((p) => new Date(p.createdAt).getTime() >= todayStart)
  const pending = todayPicks.filter((p) => p.status === 'PENDING').length
  const todaySr = todayPicks.reduce((sum, p) => sum + p.srAwarded, 0)
  const wins = todayPicks.filter((p) => p.status === 'CORRECT').length
  const losses = todayPicks.filter((p) => p.status === 'INCORRECT').length

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Prediction boards">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'h-9 rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              tab === t.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'mine' ? (
        <section aria-label="My Daily Picks" className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 font-semibold text-gold">
              <Coins className="mr-1 inline size-3.5" aria-hidden="true" />
              {Math.floor(balanceCb).toLocaleString('en-US')} CB balance
            </span>
            <span className="rounded-full border border-border px-3 py-1">
              Today: {wins}W - {losses}L · +{todaySr} SR
            </span>
            <span className="rounded-full border border-border px-3 py-1">{pending} pending</span>
          </div>
          {myPicks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
              No picks yet today. Pick a winner on any game to start earning SR.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {myPicks.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-semibold">{p.matchup}</span>
                    <span className="text-xs text-muted-foreground">
                      Picked {p.sideLabel} · {p.stakeCb.toLocaleString('en-US')} CB staked · {p.pickType === 'pre' ? 'pre-game' : 'live'} · {p.sport}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold',
                      p.status === 'CORRECT'
                        ? 'bg-success/20 text-success'
                        : p.status === 'INCORRECT'
                          ? 'bg-destructive/20 text-destructive'
                          : 'bg-secondary text-muted-foreground',
                    )}
                  >
                    {p.status === 'CORRECT' ? (
                      <>
                        <CheckCircle2 className="size-3.5" aria-hidden="true" /> CORRECT · +{p.srAwarded} SR · +{p.cbAwarded} CB
                      </>
                    ) : p.status === 'INCORRECT' ? (
                      <>
                        <XCircle className="size-3.5" aria-hidden="true" /> INCORRECT · 0 pts
                      </>
                    ) : (
                      <>
                        <Clock className="size-3.5" aria-hidden="true" /> {p.pickType === 'live' ? 'LIVE' : 'PENDING'} · +{p.srReward} SR / +{p.cbReward} CB if correct
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!signedIn ? (
            <p className="text-sm text-muted-foreground">
              <Link href="/sign-in?next=/predictions" className="font-medium text-accent hover:underline">
                Sign in
              </Link>{' '}
              to track your daily picks.
            </p>
          ) : null}
        </section>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          No {tab === 'all' ? '' : `${tab} `}games on the board right now. Check back soon.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              myPick={picksByGame.get(game.id)}
              signedIn={signedIn}
              balanceCb={balanceCb}
              onDone={() => router.refresh()}
            />
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        CloutBucks are 100% free to earn and have no cash value. Stakes are CloutBucks only — zero real money. Pre-game picks
        earn more SR than late live picks. Higher SR = {formatTierMinimumCb('Supernova')} tier rewards.
      </p>
    </div>
  )
}
