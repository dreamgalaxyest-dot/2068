'use client'

import { useActionState, useState, useTransition } from 'react'
import {
  joinPlatformTournamentAction,
  leavePlatformTournamentAction,
  type PlatformActionState,
} from '@/app/actions/platform-tournaments'
import { Button } from '@/components/ui/button'

type Props = {
  eventId: string
  format: string
  maxPlayers: number
  entrantNames: string[]
  joined: boolean
  signedIn: boolean
}

const field =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function PlatformTournamentRegister({ eventId, format, maxPlayers, entrantNames, joined, signedIn }: Props) {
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
