'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { backMatchAction, setMatchStatusAction } from '@/app/actions/phase1'
import { Button, buttonVariants } from '@/components/ui/button'
import { brPointsFor, type PlayerMode } from '@/lib/progression'
import { cn } from '@/lib/utils'

const selectClass =
  'h-9 rounded-lg border border-input bg-secondary/60 px-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function BackControl({
  matchId,
  minCents,
  maxCents = null,
  signedIn,
  alreadyBacked,
  isHost,
  mode = 'competitor',
}: {
  matchId: string
  /** Creator-set floor; 0 lets anyone back for free. */
  minCents: number
  /** Creator-set ceiling; null means no cap. */
  maxCents?: number | null
  signedIn: boolean
  alreadyBacked: boolean
  isHost: boolean
  mode?: PlayerMode
}) {
  const [amount, setAmount] = useState(minCents)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(alreadyBacked)
  const [pending, startTransition] = useTransition()

  if (!signedIn) {
    return (
      <Link href="/sign-in?next=/crowdfund" className={cn(buttonVariants({ size: 'sm' }), 'px-4')}>
        Sign in to back
      </Link>
    )
  }
  if (isHost) return <span className="text-xs text-muted-foreground">You are hosting this match</span>
  if (done) return <span className="text-sm font-medium text-success">You are backing this match</span>

  const selected = Math.min(maxCents ?? Number.POSITIVE_INFINITY, Math.max(minCents, amount))
  const outOfRange = !Number.isFinite(amount) || amount < minCents || (maxCents !== null && amount > maxCents)
  const points = brPointsFor(selected, mode)

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1 text-sm text-muted-foreground">
          <span className="sr-only">Backing amount in dollars</span>
          <span aria-hidden="true">$</span>
          <input
            type="number"
            inputMode="decimal"
            min={minCents / 100}
            max={maxCents === null ? undefined : maxCents / 100}
            step="0.01"
            value={(amount / 100).toString()}
            onChange={(e) => setAmount(Math.round(Number(e.target.value) * 100))}
            className={cn(selectClass, 'w-24 tabular-nums text-foreground')}
          />
        </label>
        <Button
          size="sm"
          className="px-4"
          disabled={pending || outOfRange}
          onClick={() =>
            startTransition(async () => {
              setError(undefined)
              const result = await backMatchAction(matchId, amount / 100)
              if (result.error) setError(result.error)
              else setDone(true)
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Back match
        </Button>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        Earns +{Number.isInteger(points) ? points : points.toFixed(1)} BR · {mode === 'fan' ? 'Fan 2x' : 'Competitor 1x'}
      </p>
      {error ? (
        <p role="alert" className="max-w-xs text-right text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function HostControls({ matchId, status, playersNeeded }: { matchId: string; status: string; playersNeeded: number }) {
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const change = (next: string) =>
    startTransition(async () => {
      setError(undefined)
      const result = await setMatchStatusAction(matchId, next)
      if (result.error) setError(result.error)
    })

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex gap-2">
        {status === 'funded' ? (
          <Button size="sm" disabled={pending} onClick={() => change('live')}>
            Go live
          </Button>
        ) : null}
        {status === 'crowdfunding' && playersNeeded > 0 ? (
          <Button size="sm" variant="outline" disabled>
            Waiting on {playersNeeded} {playersNeeded === 1 ? 'player' : 'players'}
          </Button>
        ) : null}
        {status === 'live' ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => change('complete')}>
            Mark complete
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="max-w-xs text-right text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
