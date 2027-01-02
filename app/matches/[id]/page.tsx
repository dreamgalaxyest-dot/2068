import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Radio, Swords, Users } from 'lucide-react'
import { AutoRefresh } from '@/components/auto-refresh'
import { ExtraOfferForm } from '@/components/extra-offer-form'
import { OfferList } from '@/components/extra-offer-list'
import { JoinControl } from '@/components/join-control'
import { MatchCard } from '@/components/match-card'
import { AcceptMatchButton } from '@/components/matches/accept-match-button'
import DGMatchTicket from '@/components/matches/DGMatchTicket'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { RankBadge } from '@/components/rank-badge'
import { getAccountLock } from '@/lib/account-lock'
import { listMatchOffers } from '@/lib/extra-backing'
import { interestCapFor } from '@/lib/extra-terms'
import { resolveMatchPage } from '@/lib/match-page'
import { getDailyProgress } from '@/lib/points'
import { formatDollars } from '@/lib/progression'
import { getBackedMatchIds, getScheduledMatch } from '@/lib/scheduled-matches'
import { getSessionUser } from '@/lib/session'
import { getViewer } from '@/lib/viewer'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const match = await getScheduledMatch(id).catch(() => null)
  if (match) return { title: match.title }
  const view = await resolveMatchPage(id, null).catch(() => null)
  return { title: view ? view.title : 'Match not found' }
}

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [match, user] = await Promise.all([getScheduledMatch(id).catch(() => null), getSessionUser()])

  // Scheduled crowdfund matches keep their backing page.
  if (match) return <ScheduledMatchDetail match={match} user={user} />

  // Arena matches, Go Live lobbies and match tickets all resolve here so open match cards never 404.
  const view = await resolveMatchPage(id, user?.id ?? null).catch(() => null)
  if (!view) notFound()

  const note = view.isLive
    ? 'This match is live now. Watch the stream and follow the result.'
    : view.isOpen
      ? `Open match hosted by ${view.hostName}. Accept the challenge to lock into the opponent slot.`
      : `Match ticket for ${view.title}.`

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href="/matches" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" />
        All matches
      </Link>
      <PageHeader
        eyebrow={view.isLive ? 'Live match' : view.isOpen ? 'Open match' : 'Match ticket'}
        title={view.title}
        description={note}
      />
      <AutoRefresh />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <DGMatchTicket ticket={view.ticket} viewerUserId={user?.id ?? undefined} />

        <div className="flex flex-col gap-4">
          {view.isOpen && !user ? (
            <Link
              href={`/sign-in?next=/matches/${view.id}`}
              className="flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"
            >
              Sign in to accept
            </Link>
          ) : null}
          {view.canJoin && view.joinKind ? (
            <div className="flex flex-col gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4">
              <p className="text-sm font-semibold">Opponent slot is open</p>
              <p className="text-xs text-muted-foreground">
                Join {view.hostName}&apos;s match as the challenger.
              </p>
              <AcceptMatchButton matchId={view.id} wagerCb={Number(view.ticket.wager_cb || 0)} />
            </div>
          ) : null}
          {view.isOpen && view.isPlayer && !view.isHost ? (
            <p className="rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
              You are locked into the opponent slot. Wait for the match to start.
            </p>
          ) : null}
          {view.isOpen && view.isHost ? (
            <p className="rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
              You are hosting this open match. Share the link so a challenger can accept.
            </p>
          ) : null}
          {view.lobbyHref ? (
            <Link
              href={view.lobbyHref}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-secondary"
            >
              <Swords className="size-4" aria-hidden="true" />
              Open match lobby
            </Link>
          ) : null}
          {view.liveHref ? (
            <a
              href={view.liveHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-secondary"
            >
              <Radio className="size-4" aria-hidden="true" />
              Host live stream
            </a>
          ) : null}
          {view.isLive ? (
            <Link
              href={`/live/${view.id}`}
              className="flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground"
            >
              <Radio className="size-4" aria-hidden="true" />
              Watch live
            </Link>
          ) : null}
        </div>
      </div>

      <Panel
        title="Competitors"
        description="Real gamertags, rank tiers and points for everyone in this match."
      >
        <ul className="flex flex-col gap-2">
          {(view.arena?.players?.length
            ? view.arena.players.map((p) => ({
                id: p.userId,
                tag: p.tag,
                tier: p.tier,
                sr: p.sr,
                side: p.side,
                hometown: p.hometown,
                odds: p.oddsTag,
              }))
            : view.lobby
              ? view.lobby.members.map((m) => ({
                  id: m.id,
                  tag: m.name,
                  tier: null as string | null,
                  sr: null as number | null,
                  side: m.side,
                  hometown: '',
                  odds: null as string | null,
                  state: m.state,
                }))
              : [
                  {
                    id: view.ticket.player1_id,
                    tag: view.ticket.player1_gamertag,
                    tier: view.ticket.player1_tier,
                    sr: view.ticket.player1_sr,
                    side: 'A' as const,
                    hometown: view.ticket.player1_hometown ?? '',
                    odds: view.ticket.player1_odds_tag,
                  },
                  ...(view.ticket.player2_id
                    ? [
                        {
                          id: view.ticket.player2_id,
                          tag: view.ticket.player2_gamertag ?? 'Challenger',
                          tier: view.ticket.player2_tier ?? null,
                          sr: view.ticket.player2_sr ?? null,
                          side: 'B' as const,
                          hometown: view.ticket.player2_hometown ?? '',
                          odds: view.ticket.player2_odds_tag,
                        },
                      ]
                    : []),
                ]
          ).map((p) => (
            <li key={`${p.id}-${p.side ?? 'x'}`} className="flex flex-wrap items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm">
              <Users className="size-4 text-primary" aria-hidden="true" />
              <span className="font-semibold">{p.tag}</span>
              {p.id === view.hostId ? <span className="text-xs text-accent">Host</span> : null}
              {p.id === user?.id ? <span className="text-xs text-muted-foreground">(you)</span> : null}
              {p.tier ? <RankBadge tier={p.tier as never} /> : null}
              {p.sr != null ? <span className="text-xs text-muted-foreground tabular-nums">{p.sr} SR</span> : null}
              {p.hometown ? <span className="text-xs text-muted-foreground">{p.hometown}</span> : null}
              {p.odds && p.odds !== 'OPEN' ? <span className="text-[10px] font-bold tracking-wider text-cyan-300 uppercase">{p.odds}</span> : null}
              {'state' in p && p.state && p.state !== 'admitted' ? (
                <span className="text-xs text-muted-foreground">{p.state === 'pending' ? 'waiting for host' : 'invited'}</span>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Not for Fame: bragging rights only with CloutBucks stakes and SR/BR points. No cash wagering.
        </p>
      </Panel>
    </div>
  )
}

async function ScheduledMatchDetail({
  match,
  user,
}: {
  match: NonNullable<Awaited<ReturnType<typeof getScheduledMatch>>>
  user: Awaited<ReturnType<typeof getSessionUser>>
}) {
  const [offers, viewer, backed, daily, lock] = await Promise.all([
    listMatchOffers(match.id),
    user ? getViewer() : null,
    user ? getBackedMatchIds(user.id, [match.id]) : new Set<string>(),
    user ? getDailyProgress(user.id) : null,
    user ? getAccountLock(user.id).catch(() => null) : null,
  ])

  const mode = viewer?.mode ?? 'competitor'
  const remainingCents = viewer && daily && mode === 'competitor' ? daily.remainingCents : null
  const isPlayer = !!user && match.players.some((p) => p.id === user.id)
  const isHost = user?.id === match.hostId
  const slots = { min: match.playersRequired, max: match.playersRequired }
  const slotsOpen = match.status === 'crowdfunding' || match.status === 'funded'
  const full = match.players.length >= slots.max
  const live = match.status === 'live'
  const locked = lock?.locked ?? false

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Link href="/crowdfund" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" />
        All matches
      </Link>
      <PageHeader
        eyebrow="Match"
        title={match.title}
        description={`Hosted by ${match.hostName}. ${formatDollars(match.extraRaisedCents)} in extra backing so far.`}
      />
      <AutoRefresh />

      <MatchCard
        match={match}
        viewerId={user?.id ?? null}
        backed={backed.has(match.id)}
        mode={mode}
        remainingCents={remainingCents}
        linked={false}
      />

      <Panel
        title="Players"
        description={`${match.players.length} of ${slots.max} ${slots.max === 1 ? 'slot' : 'slots'} filled. Needs ${slots.min} to go live.`}
        action={
          slotsOpen ? (
            <JoinControl
              matchId={match.id}
              signedIn={!!user}
              joined={isPlayer}
              isHost={isHost}
              full={full}
              canJoin={mode === 'competitor' && !locked}
            />
          ) : null
        }
      >
        <ul className="flex flex-wrap gap-2">
          {match.players.map((player) => (
            <li key={player.id} className="rounded-full border border-border bg-secondary/40 px-3 py-1 text-sm">
              {player.name}
              {player.id === match.hostId ? <span className="ml-1.5 text-xs text-muted-foreground">Host</span> : null}
            </li>
          ))}
        </ul>
        {locked && slotsOpen ? (
          <p role="alert" className="mt-3 text-sm text-destructive">
            Your account is locked for overdue repayments, so you cannot join matches.
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Extra backing"
        description="While a match is live, backers can add extra money for every player. Players must all accept before it takes effect."
      >
        {live ? (
          user && !isPlayer ? (
            locked ? (
              <p role="alert" className="mb-5 text-sm text-destructive">
                Your account is locked for overdue repayments, so you cannot offer extra backing.
              </p>
            ) : (
              <div className="mb-6">
                <ExtraOfferForm
                  matchId={match.id}
                  playerCount={match.players.length}
                  mode={mode}
                  interestCap={interestCapFor(viewer?.tier ?? 'Bronze')}
                  tierLabel={viewer?.tier ?? 'Bronze'}
                />
              </div>
            )
          ) : !user ? (
            <p className="mb-5 text-sm text-muted-foreground">
              <Link href={`/sign-in?next=/matches/${match.id}`} className="font-medium text-primary hover:underline">
                Sign in
              </Link>{' '}
              to offer extra backing.
            </p>
          ) : (
            <p className="mb-5 text-sm text-muted-foreground">Players cannot back their own match. Review offers from backers below.</p>
          )
        ) : (
          <EmptyState
            className="mb-5"
            title="Extra backing opens when the match goes live"
            description="Come back once the host starts the match to offer extra backing to every player."
          />
        )}
        <OfferList offers={offers} viewerId={user?.id ?? null} />
      </Panel>
    </div>
  )
}
