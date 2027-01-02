'use client'

import { useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BadgeCheck, Coins, Loader2, Plus, Swords, Trophy } from 'lucide-react'
import { WagerField } from '@/components/matches/wager-field'
import { Modal } from '@/components/ui/modal'
import { DailyQuotaTracker } from '@/components/quota/daily-quota-tracker'
import { formatTierMinimumCb, OFFICIAL_TIERS, officialTierName, tierRankOf } from '@/lib/tiers'
import { MAX_BACKING_DOLLARS, PLAYER_COUNT_PRESETS, playerCountLabel, wagerMaxCbForBackingDollars } from '@/lib/match-limits'

const backingLabel = (minCents: number, maxCents: number | null) =>
  maxCents === null ? `$${(minCents / 100).toFixed(2)}+ (no cap)` : `$${(minCents / 100).toFixed(2)}–$${(maxCents / 100).toFixed(2)}`
import type { Challenge } from '@/lib/arena/challenges'
import type { ArenaGenre, ArenaPlatform, ArenaRankTier } from '@/lib/db/schema'
import { cn } from '@/lib/utils'

const PLATFORMS: { id: ArenaPlatform | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'playstation', label: 'PS5' },
  { id: 'xbox', label: 'Xbox' },
  { id: 'steam', label: 'PC' },
]
const platformLabel = (p: ArenaPlatform) => PLATFORMS.find((x) => x.id === p)?.label ?? p

const GAMES: { label: string; genre: ArenaGenre }[] = [
  { label: 'NBA 2K', genre: 'basketball' },
  { label: 'Madden', genre: 'football' },
  { label: 'Call of Duty', genre: 'battle_royale' },
  { label: 'EA FC', genre: 'soccer' },
  { label: 'Tekken', genre: 'fighting' },
  { label: 'Fortnite', genre: 'battle_royale' },
]

const GAME_FILTERS: { label: string; genres: ArenaGenre[] }[] = [
  { label: 'All', genres: [] },
  { label: 'NBA 2K', genres: ['basketball'] },
  { label: 'Madden', genres: ['football'] },
  { label: 'Call of Duty', genres: ['battle_royale'] },
  { label: 'EA FC', genres: ['soccer'] },
  { label: 'Tekken', genres: ['fighting'] },
  { label: 'Fortnite', genres: ['battle_royale'] },
]

const TIER_LABEL = (t: ArenaRankTier) => officialTierName(t)
const tierIndex = (t: ArenaRankTier) => tierRankOf(t)

/** Challenge titles are stored as "Game — callout" so the tagline survives without a schema change. */
const splitTitle = (title: string) => {
  const [game, ...rest] = title.split(' — ')
  return { game: game || 'Open challenge', tagline: rest.join(' — ') }
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-secondary/40 text-foreground hover:bg-secondary',
      )}
    >
      {children}
    </button>
  )
}

function BackingMeter({ backers, max }: { backers: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((backers / max) * 100)) : 0
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
        <span>Crowd backing</span>
        <span className="tabular-nums">
          {backers} / {max}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Crowd backing momentum"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={backers}
        className="relative h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
        <span className="absolute inset-y-0 w-0.5 bg-foreground/60" style={{ left: `calc(${Math.max(2, Math.min(98, pct))}% - 1px)` }} aria-hidden />
      </div>
    </div>
  )
}

function ChallengeCard({ challenge, viewerId, viewerTier }: { challenge: Challenge; viewerId: string | null; viewerTier: ArenaRankTier | null }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { game, tagline } = splitTitle(challenge.gameTitle)
  const mine = viewerId === challenge.hostId
  const tiersAbove = viewerTier ? tierIndex(challenge.tier) - tierIndex(viewerTier) : 0
  const giantSlayer = !mine && tiersAbove > 0

  async function accept() {
    if (!viewerId) return router.push('/sign-in?next=/matchmaking')
    setPending(true)
    setError(null)
    try {
      const res = await fetch(`/api/arena/matches/${challenge.id}/join`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ platform: challenge.platform, crossplay: challenge.crossplay }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error?.message ?? data?.error ?? 'Could not accept this challenge.')
      router.push(`/matches/${challenge.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept this challenge.')
      setPending(false)
    }
  }

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/30 p-4">
      <header className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-base font-bold text-primary-foreground">
          {challenge.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={challenge.avatarUrl} alt="" className="size-full object-cover" />
          ) : (
            challenge.handle.slice(0, 1).toUpperCase()
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold">
            {challenge.handle}
            {challenge.verifiedOnPlatform ? <BadgeCheck className="size-4 shrink-0 text-primary" aria-label={`Verified ${platformLabel(challenge.platform)} account`} /> : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {TIER_LABEL(challenge.tier)} · {challenge.rating.toLocaleString()} pts
          </p>
        </div>
        <span
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider',
            challenge.status === 'live' ? 'border-destructive/30 bg-destructive/15 text-destructive' : 'border-success/30 bg-success/15 text-success',
          )}
        >
          <span className={cn('size-1.5 rounded-full bg-current', challenge.status === 'live' && 'animate-pulse')} aria-hidden />
          {challenge.status === 'live' ? 'Live' : 'Open'}
        </span>
      </header>

      <div>
        <p className="font-medium text-balance">
          {game} <span className="text-muted-foreground">· {platformLabel(challenge.platform)}{challenge.crossplay ? ' · Crossplay' : ''}</span>
        </p>
        {tagline ? <p className="mt-0.5 text-sm text-pretty text-muted-foreground">&ldquo;{tagline}&rdquo;</p> : null}
      </div>

      {challenge.wagerCb > 0 ? (
        <p className="flex w-fit items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-bold text-accent">
          <Coins className="size-3.5" aria-hidden />
          {challenge.wagerCb.toLocaleString('en-US')} CB wager · pot {(challenge.wagerCb * 2).toLocaleString('en-US')} CB
        </p>
      ) : null}

      {giantSlayer ? (
        <p className="flex w-fit items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
          <Trophy className="size-3.5" aria-hidden />
          Giant Slayer · {tiersAbove} {tiersAbove === 1 ? 'tier' : 'tiers'} up
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {playerCountLabel(challenge.playerTarget)} required to start · Backing {backingLabel(challenge.minBackingCents, challenge.maxBackingCents)}
      </p>

      <BackingMeter backers={challenge.backerCount} max={challenge.maxBackers} />

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mt-auto flex gap-2">
        {mine ? (
          <Link href={`/matches/${challenge.id}`} className="flex h-10 flex-1 items-center justify-center rounded-lg bg-secondary text-sm font-semibold hover:bg-secondary/80">
            Your challenge
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => (challenge.wagerCb > 0 && !confirming ? setConfirming(true) : void accept())}
            disabled={pending || challenge.status !== 'open'}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Swords className="size-4" aria-hidden />}
            {confirming ? `Match ${challenge.wagerCb.toLocaleString('en-US')} CB` : 'Accept Challenge'}
          </button>
        )}
        <Link
          href={`/matches/${challenge.id}`}
          className="flex h-10 flex-1 items-center justify-center rounded-lg border border-border text-sm font-semibold hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Back Match · {backingLabel(challenge.minBackingCents, challenge.maxBackingCents)}
        </Link>
      </div>
    </article>
  )
}

function PostChallengeModal({
  open,
  onClose,
  signedIn,
  viewerTier,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  viewerTier: ArenaRankTier | null
}) {
  const router = useRouter()
  const uid = useId()
  const [game, setGame] = useState(GAMES[0].label)
  const [platform, setPlatform] = useState<ArenaPlatform>('playstation')
  const [crossplay, setCrossplay] = useState(false)
  const [tagline, setTagline] = useState('')
  const [wager, setWager] = useState(0)
  const [playersChoice, setPlayersChoice] = useState('1v1')
  const [customPlayers, setCustomPlayers] = useState('')
  const [minBacking, setMinBacking] = useState('0')
  const [maxBacking, setMaxBacking] = useState('10')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!signedIn) return router.push('/sign-in?next=/matchmaking')
    const genre = GAMES.find((g) => g.label === game)?.genre ?? 'basketball'
    const cleanTagline = tagline.trim().replace(/\s+/g, ' ').slice(0, 40)
    const gameTitle = (cleanTagline ? `${game} — ${cleanTagline}` : game).slice(0, 80)
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/arena/matches', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: '1v1',
          genre,
          platform,
          gameTitle,
          crossplay,
          wagerCloutbucks: wager,
          playerTarget:
            playersChoice === 'custom'
              ? customPlayers
              : (PLAYER_COUNT_PRESETS.find((p) => p.id === playersChoice)?.players ?? 2),
          minBackingDollars: minBacking,
          maxBackingDollars: maxBacking,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error?.message ?? data?.error ?? 'Could not post your challenge.')
      onClose()
      setTagline('')
      setWager(0)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post your challenge.')
    } finally {
      setPending(false)
    }
  }

  const field = 'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

  return (
    <Modal open={open} onClose={onClose} title="Post an open challenge" description="Any player who meets the match rules can accept it.">
      <form onSubmit={submit} className="flex flex-col gap-4 overflow-y-auto p-5">
        {viewerTier ? (
          <p className="rounded-lg bg-secondary/60 px-3 py-2 text-sm">
            You compete as <strong>{TIER_LABEL(viewerTier)}</strong>. Backers must put at least{' '}
            <strong>{formatTierMinimumCb(viewerTier)}</strong> behind you each time.
          </p>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-game`} className="text-sm font-medium">Game</label>
          <select id={`${uid}-game`} value={game} onChange={(e) => setGame(e.target.value)} className={field}>
            {GAMES.map((g) => (
              <option key={g.label}>{g.label}</option>
            ))}
          </select>
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Platform</legend>
          <div className="flex gap-2">
            {PLATFORMS.filter((p) => p.id !== 'all').map((p) => (
              <Pill key={p.id} active={platform === p.id} onClick={() => setPlatform(p.id as ArenaPlatform)}>
                {p.label}
              </Pill>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={crossplay} onChange={(e) => setCrossplay(e.target.checked)} className="size-4" />
          Allow crossplay opponents
        </label>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-tag`} className="text-sm font-medium">Callout tagline <span className="font-normal text-muted-foreground">(optional)</span></label>
          <input id={`${uid}-tag`} value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={40} placeholder="Run it back, no excuses" className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-players`} className="text-sm font-medium">Player count required to start</label>
          <select id={`${uid}-players`} value={playersChoice} onChange={(e) => setPlayersChoice(e.target.value)} className={field}>
            {PLAYER_COUNT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({p.players} players)
              </option>
            ))}
            <option value="custom">Custom size</option>
          </select>
          {playersChoice === 'custom' ? (
            <input
              aria-label="Custom players required to start"
              type="number"
              min={2}
              max={64}
              required
              value={customPlayers}
              onChange={(e) => setCustomPlayers(e.target.value)}
              placeholder="Players required to start (2–64)"
              className={field}
            />
          ) : null}
        </div>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-1.5 text-sm font-medium">Custom backing limits ($)</legend>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Minimum backing ($)</span>
            <input type="number" min={0} max={MAX_BACKING_DOLLARS} step="0.01" required value={minBacking} onChange={(e) => setMinBacking(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Maximum backing ($)</span>
            <input type="number" min={0} max={MAX_BACKING_DOLLARS} step="0.01" inputMode="decimal" placeholder="No cap" value={maxBacking} onChange={(e) => setMaxBacking(e.target.value)} className={field} />
          </label>
        </fieldset>
        <WagerField
          value={wager}
          onChange={setWager}
          disabled={pending}
          currentTier={viewerTier}
          max={wagerMaxCbForBackingDollars(maxBacking)}
        />
        <p className="text-xs text-muted-foreground">
          CloutBucks wagers must stay inside your backing limits (2 CB = $1).
        </p>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <button
          type="submit"
          disabled={pending}
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {signedIn ? 'Post challenge' : 'Sign in to post'}
        </button>
      </form>
    </Modal>
  )
}

export function MatchmakingHub({
  challenges,
  viewerId,
  viewerTier,
  initialHigherOnly = false,
}: {
  challenges: Challenge[]
  viewerId: string | null
  viewerTier: ArenaRankTier | null
  initialHigherOnly?: boolean
}) {
  const [platform, setPlatform] = useState<ArenaPlatform | 'all'>('all')
  const [game, setGame] = useState('All')
  const [tier, setTier] = useState<ArenaRankTier | 'all'>('all')
  const [higherOnly, setHigherOnly] = useState(initialHigherOnly)
  const [posting, setPosting] = useState(false)

  const viewerRank = viewerTier ? tierRankOf(viewerTier) : 0
  const visible = useMemo(() => {
    const gameGenres = GAME_FILTERS.find((g) => g.label === game)?.genres ?? []
    return (challenges ?? []).filter(
      (c) =>
        (gameGenres.length === 0 || gameGenres.includes(c.genre)) &&
        (platform === 'all' || c.platform === platform) &&
        (tier === 'all' || c.tier === tier) &&
        (!higherOnly || c.hostId === viewerId || tierRankOf(c.tier) > viewerRank) &&
        (!higherOnly || c.hostId !== viewerId),
    )
  }, [challenges, game, platform, tier, higherOnly, viewerRank, viewerId])

  const findHigherTier = () => {
    setTier('all')
    setHigherOnly(true)
  }

  return (
    <div className="flex flex-col gap-4">
      <DailyQuotaTracker onFindHigherTier={findHigherTier} />
      {higherOnly ? (
        <p className="flex items-center justify-between gap-3 rounded-lg bg-primary/10 px-3 py-2 text-sm">
          <span>Showing only players above your tier.</span>
          <button type="button" onClick={() => setHigherOnly(false)} className="font-semibold underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            Show all
          </button>
        </p>
      ) : null}
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-wide">Open Challenges</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Accept a challenge to play it, or back a match to put your rating behind a player.</p>
          </div>
          <button
            type="button"
            onClick={() => setPosting(true)}
            className="flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Plus className="size-3.5" aria-hidden />
            Post Open Challenge
          </button>
        </div>
        <div role="group" aria-label="Filter by game" className="-mx-1 flex w-full min-w-0 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {GAME_FILTERS.map((g) => (
            <Pill key={g.label} active={game === g.label} onClick={() => setGame(g.label)}>
              {g.label}
            </Pill>
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <div role="group" aria-label="Filter by platform" className="-mx-1 flex w-full min-w-0 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {PLATFORMS.map((p) => (
              <Pill key={p.id} active={platform === p.id} onClick={() => setPlatform(p.id)}>
                {p.label}
              </Pill>
            ))}
          </div>
          <div role="group" aria-label="Filter by rank tier" className="-mx-1 flex w-full min-w-0 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Pill active={tier === 'all'} onClick={() => setTier('all')}>All tiers</Pill>
            {OFFICIAL_TIERS.map((t) => (
              <Pill key={t.tier} active={tier === t.legacy} onClick={() => setTier(t.legacy)}>
                {t.tier} · {formatTierMinimumCb(t.legacy)}
              </Pill>
            ))}
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <p className="font-semibold">No open challenges match</p>
          <p className="mt-1 text-sm text-muted-foreground">Clear a filter, or post the first challenge and let someone take it.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((c) => (
            <li key={c.id} className="flex">
              <div className="flex w-full flex-col">
                <ChallengeCard challenge={c} viewerId={viewerId} viewerTier={viewerTier} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <PostChallengeModal open={posting} onClose={() => setPosting(false)} signedIn={!!viewerId} viewerTier={viewerTier} />
    </div>
  )
}
