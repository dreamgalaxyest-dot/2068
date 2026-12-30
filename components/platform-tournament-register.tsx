'use client'

import { useActionState, useState, useTransition } from 'react'
import {
  joinPlatformTournamentAction,
  leavePlatformTournamentAction,
  voteForGameAction,
  type PlatformActionState,
} from '@/app/actions/platform-tournaments'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = {
  eventId: string
  format: string
  maxPlayers: number
  entrantNames: string[]
  joined: boolean
  signedIn: boolean
  gameOptions: string[]
  tally: Record<string, number>
  myVote: string | null
}

export function GameVote({
  eventId,
  options,
  tally,
  myVote,
  canVote,
}: {
  eventId: string
  options: string[]
  tally: Record<string, number>
  myVote: string | null
  canVote: boolean
}) {
  const [voting, startVote] = useTransition()
  const [optimistic, setOptimistic] = useState<string | null>(null)
  const [result, setResult] = useState<PlatformActionState>({})
  const chosen = optimistic ?? myVote
  const total = options.reduce((sum, game) => sum + (tally[game] ?? 0), 0)

  function vote(game: string) {
    setOptimistic(game)
    startVote(async () => {
      const next = await voteForGameAction(eventId, game)
      setResult(next)
      if (next.error) setOptimistic(null)
    })
  }

  return (
    <fieldset className="flex flex-col gap-2" disabled={voting}>
      <legend className="text-sm font-semibold">Vote on the game</legend>
      <p className="text-xs text-muted-foreground">
        {canVote
          ? 'Pick the game you want to play. You can change your vote until the tournament starts.'
          : 'Register for a slot to vote. The most voted game is locked in when the tournament starts.'}
      </p>
      <ul className="flex flex-col gap-2">
        {options.map((game) => {
          const switched = optimistic !== null && optimistic !== myVote
          const count = Math.max(
            0,
            (tally[game] ?? 0) + (switched ? (optimistic === game ? 1 : 0) - (myVote === game ? 1 : 0) : 0),
          )
          const share = total > 0 ? Math.round((count / total) * 100) : 0
          const selected = chosen === game
          return (
            <li key={game}>
              <button
                type="button"
                disabled={!canVote}
                aria-pressed={selected}
                onClick={() => vote(game)}
                className={cn(
                  'relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed',
                  selected ? 'border-primary bg-primary/10' : 'border-border bg-secondary/60 enabled:hover:bg-secondary',
                )}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 bg-primary/15 transition-[width]"
                  style={{ width: `${share}%` }}
                />
                <span className="relative">{game}</span>
                <span className="relative text-xs text-muted-foreground">
                  {count} {count === 1 ? 'vote' : 'votes'}
                  {selected ? ' · your pick' : ''}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p role="status" className="text-sm">
        {result.error ? <span className="text-destructive">{result.error}</span> : null}
        {result.ok ? <span className="text-success">{result.message}</span> : null}
      </p>
    </fieldset>
  )
}

const field =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function PlatformTournamentRegister({
  eventId,
  format,
  maxPlayers,
  entrantNames,
  joined,
  signedIn,
  gameOptions,
  tally,
  myVote,
}: Props) {
  const [state, action, pending] = useActionState<PlatformActionState, FormData>(
    joinPlatformTournamentAction.bind(null, eventId),
    {},
  )
  const [leaving, startLeave] = useTransition()
  const [leaveState, setLeaveState] = useState<PlatformActionState>({})
  const isTeam = format === 'Team'
  const remaining = Math.max(maxPlayers - entrantNames.length, 0)

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {remaining === 0
          ? 'Every slot is taken.'
          : `${entrantNames.length} of ${maxPlayers} slots taken. The bracket builds and goes live automatically when the last ${remaining === 1 ? 'slot fills' : `${remaining} slots fill`}.`}
      </p>

      {entrantNames.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Registered entrants">
          {entrantNames.map((name) => (
            <li key={name} className="rounded-full border border-border bg-secondary/60 px-3 py-1 text-xs font-medium">
              {name}
            </li>
          ))}
        </ul>
      ) : null}

      {gameOptions.length > 0 ? (
        <GameVote eventId={eventId} options={gameOptions} tally={tally} myVote={myVote} canVote={signedIn && joined} />
      ) : null}

      {!signedIn ? (
        <p className="text-sm text-muted-foreground">Sign in to take a slot.</p>
      ) : joined ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-medium text-success">You are registered.</p>
          <Button
            size="sm"
            variant="outline"
            disabled={leaving}
            onClick={() => startLeave(async () => setLeaveState(await leavePlatformTournamentAction(eventId)))}
          >
            Leave tournament
          </Button>
          {leaveState.error ? <p role="status" className="text-sm text-destructive">{leaveState.error}</p> : null}
        </div>
      ) : (
        <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {isTeam ? (
            <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">
              Team name
              <input name="teamName" required maxLength={24} className={field} placeholder="Team Nova" />
            </label>
          ) : null}
          <Button type="submit" disabled={pending || remaining === 0}>
            {pending ? 'Registering...' : isTeam ? 'Register my team' : 'Take a slot'}
          </Button>
        </form>
      )}

      <p role="status" className="text-sm">
        {state.error ? <span className="text-destructive">{state.error}</span> : null}
        {state.ok ? <span className="text-success">{state.message}</span> : null}
      </p>
    </div>
  )
}
