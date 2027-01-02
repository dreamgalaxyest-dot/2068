import type { Metadata } from 'next'
import { AdSlot } from '@/components/ad-slot'
import { PageHeader, Panel, EmptyState } from '@/components/panel'
import { MatchmakingQueue } from '@/components/matchmaking-queue'
import { MatchmakingHub } from '@/components/matchmaking-hub'
import { PresenceRadar } from '@/components/presence-radar'
import { QueueRadar } from '@/components/queue-radar'
import MatchScheduleCalendar from '@/components/matches/MatchScheduleCalendar'
import { MatchTicketsBoard } from '@/components/matches/match-tickets-board'
import HometownSyncBanner from '@/components/profile/HometownSyncBanner'
import { getArenaTier, listChallenges } from '@/lib/arena/challenges'
import { MatchHistory } from '@/components/rank-widgets'
import { RankBadge } from '@/components/rank-badge'
import { getLeaderboard, getRecentMatches } from '@/lib/stats'
import { getViewer } from '@/lib/viewer'

export const metadata: Metadata = { title: 'Matchmaking' }

export const dynamic = 'force-dynamic'

export default async function MatchmakingPage({ searchParams }: { searchParams: Promise<{ higher?: string }> }) {
  const { higher } = await searchParams
  const viewer = await getViewer().catch(() => null)
  const [leaderboard, recentMatches, challenges, viewerTier] = await Promise.all([
    getLeaderboard(10).catch(() => []),
    viewer ? getRecentMatches(viewer.userId).catch(() => []) : Promise.resolve([]),
    listChallenges(),
    viewer ? getArenaTier(viewer.userId) : Promise.resolve(null),
  ])

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Play"
        title="Matchmaking"
        description="Queue for solo ranked lobbies or head-to-head 1v1 duels. Every result moves your skill rating."
      />
      <AdSlot format="horizontal" />
      <Panel>
        <MatchmakingHub challenges={challenges ?? []} viewerId={viewer?.userId ?? null} viewerTier={viewerTier} initialHigherOnly={higher === '1'} />
      </Panel>
      {viewer ? (
        <Panel title="Schedule a match" description="Pick an open date, set a wager in CloutBucks and share your ticket.">
          <div className="flex flex-col gap-4">
            <HometownSyncBanner userId={viewer.userId} />
            <MatchScheduleCalendar userId={viewer.userId} />
          </div>
        </Panel>
      ) : null}
      {viewer ? (
        <Panel
          title="Your match tickets"
          description="Scheduling a match or pairing with an opponent creates a DraftKings-style ticket with tiers and favorite/underdog tags."
        >
          <MatchTicketsBoard
            viewerUserId={viewer.userId}
            mine
            emptyMessage="No match tickets yet. Schedule a match or find an opponent."
          />
        </Panel>
      ) : null}
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Find a match" className="xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <QueueRadar />
            {viewer ? <PresenceRadar /> : null}
          </div>
          <MatchmakingQueue />
        </Panel>
        <Panel title="Top players">
          {leaderboard.length === 0 ? (
            <EmptyState title="No ranked players yet" description="Verified match results will populate the ladder." />
          ) : (
            <ol className="flex flex-col gap-2">
              {leaderboard.map((p, i) => (
                <li key={p.userId} className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm">
                  <span className="w-5 font-display font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.tag}</p>
                    <p className="text-xs text-muted-foreground">{p.region}</p>
                  </div>
                  <RankBadge tier={p.rank} />
                  <span className="w-12 text-right font-display font-semibold tabular-nums">{p.rating}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
      <Panel title="Your recent matches">
        <MatchHistory matches={recentMatches} />
      </Panel>
    </div>
  )
}
