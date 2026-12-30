import Link from 'next/link'
import { Vote } from 'lucide-react'
import { GameVote } from '@/components/platform-tournament-register'
import { getGameVotes, listEntrants, listPlatformEvents } from '@/lib/platform-tournaments'

type Viewer = { userId: string } | null

/** Open 2068-hosted tournaments that still let players vote on the game, shown on the main page. */
export async function HomeGameVotes({ viewer }: { viewer: Viewer }) {
  const events = (await listPlatformEvents().catch(() => []))
    .filter((e) => e.status === 'registering' && e.gameOptions.length > 0)
    .slice(0, 3)
  if (events.length === 0) return null

  const rows = await Promise.all(
    events.map(async (event) => {
      const entrants = await listEntrants(event.id).catch(() => [])
      const votes = await getGameVotes(
        event.id,
        event.gameOptions,
        entrants.map((e) => e.userId),
      ).catch(() => ({ tally: {}, ownVotes: {} as Record<string, string> }))
      return {
        event,
        joined: entrants.some((e) => e.userId === viewer?.userId),
        tally: votes.tally,
        myVote: viewer ? (votes.ownVotes[viewer.userId] ?? null) : null,
        filled: entrants.length,
      }
    }),
  )

  return (
    <section aria-labelledby="home-votes-heading" className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Vote className="size-5 text-accent" aria-hidden="true" />
        <h2 id="home-votes-heading" className="font-display text-xl font-bold">
          Vote on the game
        </h2>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {rows.map(({ event, joined, tally, myVote, filled }) => (
          <div key={event.id} className="glass-card flex flex-col gap-3 rounded-2xl p-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-display text-lg font-semibold">{event.name}</h3>
              <p className="text-xs text-muted-foreground">
                {filled}/{event.maxPlayers} registered · {event.format}
                {event.prize ? ` · Prize pool ${event.prize}` : ''}
              </p>
            </div>
            <GameVote
              eventId={event.id}
              options={event.gameOptions}
              tally={tally}
              myVote={myVote}
              canVote={Boolean(viewer) && joined}
            />
            {!joined ? (
              <Link href={`/tournaments?event=${event.id}`} className="text-sm font-semibold text-primary hover:underline">
                {viewer ? 'Register for a slot to vote' : 'Sign in and register to vote'}
              </Link>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  )
}
