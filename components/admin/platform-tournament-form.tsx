'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { createPlatformTournamentAction, type PlatformActionState } from '@/app/actions/platform-tournaments'
import BracketPrizeInput from '@/components/brackets/BracketPrizeInput'
import { Button } from '@/components/ui/button'
import { TOURNAMENT_FORMATS } from '@/lib/tournament-formats'

const field =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function PlatformTournamentForm() {
  const [state, action, pending] = useActionState<PlatformActionState, FormData>(createPlatformTournamentAction, {})
  const [format, setFormat] = useState<string>(TOURNAMENT_FORMATS[0].id)
  const [prize, setPrize] = useState('')
  const [voting, setVoting] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const [seenState, setSeenState] = useState(state)
  if (state !== seenState) {
    setSeenState(state)
    if (state.ok) {
      setPrize('')
      setVoting(false)
    }
  }

  useEffect(() => {
    if (state.ok) formRef.current?.reset()
  }, [state])

  return (
    <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
        Tournament name
        <input name="name" required maxLength={80} className={field} placeholder="2068 Open Cup" />
      </label>
      <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
        <input
          type="checkbox"
          checked={voting}
          onChange={(e) => setVoting(e.target.checked)}
          className="size-4 accent-primary"
        />
        Let players vote on the game
      </label>
      {voting ? (
        <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
          Games to vote on
          <textarea
            name="gameOptions"
            required
            rows={4}
            className={field}
            placeholder={'Street Fighter 6\nTekken 8\nMortal Kombat 1'}
          />
          <span className="text-xs font-normal text-muted-foreground">
            One game per line, 2 to 6 choices. Registered players vote and the most voted game is locked in when the
            tournament starts. Ties are settled at random.
          </span>
        </label>
      ) : (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Game
          <input name="game" required maxLength={40} className={field} placeholder="Street Fighter 6" />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Format
        <select name="format" value={format} onChange={(e) => setFormat(e.target.value)} className={field}>
          {TOURNAMENT_FORMATS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {format === 'Team' ? 'Team slots' : 'Player slots'}
        <select name="maxPlayers" defaultValue="8" className={field}>
          {[2, 4, 8, 16].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="text-xs font-normal text-muted-foreground">
          The bracket builds and goes live by itself when every slot is taken.
        </span>
      </label>
      <div>
        <input type="hidden" name="prize" value={prize ? `${prize} CB` : ''} />
        <BracketPrizeInput value={prize} onChange={(value) => setPrize(value.replace(/\D/g, '').slice(0, 9))} />
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
        Start time (optional, shown to players)
        <input name="startsAt" type="datetime-local" className={field} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Creating...' : 'Create tournament'}
        </Button>
        <p role="status" className="text-sm">
          {state.error ? <span className="text-destructive">{state.error}</span> : null}
          {state.ok ? <span className="text-success">{state.message}</span> : null}
        </p>
      </div>
    </form>
  )
}
