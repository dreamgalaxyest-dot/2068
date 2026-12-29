import { GoLiveButton } from '@/components/go-live-button'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Radio, Swords, Trophy, Video } from 'lucide-react'
import { MatchCard } from '@/components/match-card'
import { MatchTicketsBoard } from '@/components/matches/match-tickets-board'
import { EmptyState, PageHeader } from '@/components/panel'
import { lobbyTitle, LOBBY_FORMAT_LABEL, listLiveFeed, listLiveArenaMatches } from '@/lib/match-page'
import { listOpenLobbies } from '@/lib/lobby'
import { getBackedMatchIds, listScheduledMatches } from '@/lib/scheduled-matches'
import { cn } from '@/lib/utils'
import { getViewer } from '@/lib/viewer'

export const metadata: Metadata = { title: 'Matches' }
export const dynamic = 'force-dynamic'

type ViewId = 'live' | 'open' | 'completed'

const VIEW_LABELS: Record<ViewId, string> = {
  live: 'Live now',
  open: 'Open matches',
  completed: 'Completed',
}

export default async function MatchesPage({ searchParams }: { searchParams: Promise<{ view?: string; game?: string }> }) {
  const params = await searchParams
  const view: ViewId = params.view === 'open' || params.view === 'completed' ? params.view : 'live'
  const viewer = await getViewer().catch(() => null)

  const [feed, completed, arenaLive, openLobbies] = await Promise.all([
    listLiveFeed(60).catch(() => ({ scheduled: [], items: [] })),
    listScheduledMatches(['complete'], 60).catch(() => []),
    listLiveArenaMatches(24).catch(() => []),
    listOpenLobbies(60).catch(() => []),
  ])

  const backed = viewer ? await getBackedMatchIds(viewer.userId, feed.scheduled.map((m) => m.id)).catch(() => new Set<string>()) : new Set<string>()
  const openOnlyLobbies = openLobbies.filter((l) => l.status === 'matched')

  const href = (v: string) => `/matches?view=${v}`
  const chip = (active: boolean) =>
    cn(
      'rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground',
      active && 'border-primary/50 bg-primary/15 text-foreground',
    )

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader eyebrow="Watch" title="Matches" description="Live broadcasts, open matches you can join right now, and the archive of completed matches." />
      <div className="flex flex-wrap gap-3">
        <GoLiveButton allowWager />
        <GoLiveButton label="Post Open Challenge" allowWager />
      </div>
      <nav aria-label="Match view" className="flex flex-wrap gap-2">
        {(Object.keys(VIEW_LABELS) as ViewId[]).map((id) => (
          <Link key={id} href={href(id)} aria-current={id === view ? 'page' : undefined} className={chip(id === view)}>
            {VIEW_LABELS[id]}
          </Link>
        ))}
      </nav>

      {view === 'live' ? (
        feed.items.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {feed.scheduled.map((m) => (
              <MatchCard key={m.id} match={m} viewerId={viewer?.userId ?? null} backed={backed.has(m.id)} compact hrefBase="/matches" />
            ))}
            {arenaLive
              .filter((a) => !feed.items.some((i) => i.id === a.id && i.kind === 'lobby'))
              .map((a) => (
                <Link
                  key={`arena-${a.id}`}
                  href={a.href}
                  className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-secondary/30 p-4 transition-colors hover:bg-secondary/60"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{a.title}</span>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-destructive uppercase">
                      <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden />
                      Live
                    </span>
                  </span>
                  <span className="text-sm text-muted-foreground">Hosted by {a.host}</span>
                </Link>
              ))}
            {feed.items
              .filter((i) => i.kind !== 'match')
              .map((item) => (
                <Link
                  key={`${item.kind}-${item.id}`}
                  href={item.href}
                  className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-secondary/30 p-4 transition-colors hover:bg-secondary/60"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-semibold">
                      {item.kind === 'stream' ? <Video className="size-4 shrink-0 text-destructive" aria-hidden /> : <Swords className="size-4 shrink-0 text-destructive" aria-hidden />}
                      <span className="truncate">{item.title}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-destructive uppercase">
                      <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden />
                      {item.badge}
                    </span>
                  </span>
                  <span className="truncate text-sm text-muted-foreground">{item.subtitle}</span>
                </Link>
              ))}
          </div>
        ) : (
          <EmptyState icon={Radio} title="No matches are live right now" description="Open a Go Live studio, or check Open matches to jump into a challenge." />
        )
      ) : null}

      {view === 'open' ? (
        openOnlyLobbies.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {openOnlyLobbies.map((l) => {
              const host = l.members.find((m) => m.id === l.hostId)?.name ?? l.players.find((p) => p.id === l.hostId)?.name ?? 'Host'
              const taken = l.members.filter((m) => m.state === 'admitted').length
              return (
                <Link
                  key={l.id}
                  href={`/matches/${l.id}`}
                  className="flex flex-col gap-2 rounded-xl border border-emerald-500/30 bg-secondary/30 p-4 transition-colors hover:bg-secondary/60"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-balance">{lobbyTitle(l, host)}</span>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-success/30 bg-success/15 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-success uppercase">
                      <span className="size-1.5 rounded-full bg-current" aria-hidden />
                      Open
                    </span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {host} · {LOBBY_FORMAT_LABEL[l.format] ?? l.format} · {taken} locked in · Not for Fame
                  </span>
                  <span className="mt-auto text-xs font-semibold text-emerald-300">Accept challenge →</span>
                </Link>
              )
            })}
          </div>
        ) : (
          <EmptyState icon={Swords} title="No open matches right now" description="Post an open challenge and wait for someone to accept." />
        )
      ) : null}

      {view === 'completed' ? (
        completed.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {completed.map((m) => (
              <MatchCard key={m.id} match={m} viewerId={viewer?.userId ?? null} backed={backed.has(m.id)} compact hrefBase="/matches" />
            ))}
          </div>
        ) : (
          <EmptyState icon={Trophy} title="No completed matches yet" description="Finished matches show up here with their official tickets." />
        )
      ) : null}

      {view === 'open' ? (
        <section aria-labelledby="open-lobbies-heading" className="flex flex-col gap-3">
          <h2 id="open-lobbies-heading" className="font-display text-lg font-semibold">
            Open match tickets
          </h2>
          <MatchTicketsBoard viewerUserId={viewer?.userId} status="open" emptyMessage="No open match tickets right now." />
        </section>
      ) : null}

      {view !== 'open' ? (
        <section aria-labelledby="open-tickets-heading" className="flex flex-col gap-3">
          <h2 id="open-tickets-heading" className="font-display text-lg font-semibold">
            Open match tickets
          </h2>
          <MatchTicketsBoard viewerUserId={viewer?.userId} status="open" emptyMessage="No open match tickets right now." />
        </section>
      ) : null}
    </div>
  )
}
