import type { Metadata } from 'next'
import { Trophy } from 'lucide-react'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { LiveBracket } from '@/components/live-bracket'
import { TournamentList } from '@/components/tournament-list'
import { TournamentCreateForm } from '@/components/tournament-create-form'
import { TournamentStartForm } from '@/components/tournament-start-form'
import { getBracketWithFallback } from '@/lib/bracket'
import { PlatformTournamentRegister } from '@/components/platform-tournament-register'
import { listEvents } from '@/lib/events'
import { getGameVotes, listEntrants } from '@/lib/platform-tournaments'
import { getViewer } from '@/lib/viewer'

export const metadata: Metadata = { title: 'Tournaments' }

type Props = { searchParams: Promise<{ event?: string }> }

export default async function TournamentsPage({ searchParams }: Props) {
  const { event: eventId } = await searchParams
  const [viewer, events] = await Promise.all([getViewer().catch(() => null), listEvents()])
  const selected =
    events.find((e) => e.id === eventId) ?? events.find((e) => e.status === 'live') ?? events[0] ?? null
  const bracket = selected ? await getBracketWithFallback(selected.id) : []
  const entrants =
    selected?.platformHosted && selected.status === 'registering'
      ? await listEntrants(selected.id).catch(() => [])
      : []
  const votes = selected
    ? await getGameVotes(
        selected.id,
        selected.gameOptions,
        entrants.map((e) => e.userId),
      ).catch(() => ({ tally: {}, ownVotes: {} as Record<string, string> }))
    : { tally: {}, ownVotes: {} as Record<string, string> }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Compete"
        title="Tournaments"
        description="Follow live brackets in real time, register for open events, and track your path to the Grand Final."
      />
      <Panel
        id="bracket"
        title={selected ? selected.name : 'Bracket'}
        description={selected ? `${selected.game} · ${selected.format}${selected.prize ? ` · Prize pool ${selected.prize}` : ''}` : undefined}
      >
        {selected ? (
          <LiveBracket tournamentId={selected.id} initialMatches={bracket} focusTag={viewer?.tag} allowReporting />
        ) : (
          <EmptyState
            icon={Trophy}
            title="No events yet"
            description="Once an organizer creates an event, its bracket will appear here."
          />
        )}
      </Panel>
      {selected?.platformHosted && selected.status === 'registering' ? (
        <Panel
          title={`Register for ${selected.name}`}
          description="Hosted by 2068. Nobody needs to run it: the bracket is seeded at random and goes live when the last slot fills."
        >
          <PlatformTournamentRegister
            eventId={selected.id}
            format={selected.format}
            maxPlayers={selected.maxPlayers}
            entrantNames={entrants.map((e) => e.name)}
            joined={entrants.some((e) => e.userId === viewer?.userId)}
            signedIn={Boolean(viewer)}
            gameOptions={selected.gameOptions}
            tally={votes.tally}
            myVote={viewer ? (votes.ownVotes[viewer.userId] ?? null) : null}
          />
        </Panel>
      ) : null}
      {selected && !selected.platformHosted && viewer && selected.ownerId === viewer.userId && selected.status !== 'live' && selected.status !== 'complete' && bracket.length === 0 ? (
        <Panel title={`Start ${selected.name}`} description={`${selected.format} format. Add the entrants to build the bracket and go live.`}>
          <TournamentStartForm eventId={selected.id} format={selected.format} />
        </Panel>
      ) : null}
      <Panel title="All events" description="Live, open for registration, and coming soon.">
        <TournamentList items={events} selectedId={selected?.id} />
      </Panel>
      {viewer ? (
        <Panel title="Create a tournament" description="Choose Team or 1v1 / King of the Hill, then start it when your entrants are ready.">
          <TournamentCreateForm />
        </Panel>
      ) : null}
    </div>
  )
}
