'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Loader2, Lock } from 'lucide-react'
import { authClient } from '@/lib/auth-client'

const DEADLINE_KEY = 'dg-lockout-deadline'
const LOCKOUT_MS = 5 * 60_000

const format = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** The deadline survives reloads so refreshing the page cannot restart the five minutes. */
function readDeadline(): number {
  const stored = Number(sessionStorage.getItem(DEADLINE_KEY))
  if (stored > 0) return stored
  const fresh = Date.now() + LOCKOUT_MS
  sessionStorage.setItem(DEADLINE_KEY, String(fresh))
  return fresh
}

/**
 * Shown at the top of /billing for an expired free trial. Counts down five minutes and signs the player
 * out at 00:00 unless they activate a membership or choose Fan Mode.
 */
export function TrialLockoutGate({ activateHref = '#plans' }: { activateHref?: string }) {
  const router = useRouter()
  const [remaining, setRemaining] = useState<number | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const expire = useCallback(async () => {
    sessionStorage.clear()
    localStorage.removeItem('dg-quota-snooze-until')
    await authClient.signOut().catch(() => undefined)
    window.location.assign('/sign-in?reason=expired')
  }, [])

  useEffect(() => {
    const deadline = readDeadline()
    let done = false
    const tick = () => {
      const left = deadline - Date.now()
      setRemaining(Math.max(0, left))
      if (left <= 0 && !done) {
        done = true
        void expire()
      }
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [expire])

  async function chooseFanMode() {
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/membership/fan-mode', { method: 'POST' })
      if (!res.ok) throw new Error('Could not switch to Fan Mode. Please try again.')
      sessionStorage.removeItem(DEADLINE_KEY)
      router.push('/')
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not switch to Fan Mode.')
      setPending(false)
    }
  }

  const urgent = remaining !== null && remaining <= 60_000

  return (
    <section aria-labelledby="lockout-title" className="flex flex-col gap-4 rounded-2xl border border-destructive/40 bg-destructive/10 p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/20 text-destructive">
          <Lock className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="lockout-title" className="text-lg font-bold text-balance">
            Your free tier has ended
          </h2>
          <p className="mt-1 text-pretty text-muted-foreground">
            Upgrade to a membership or select Fan Mode to continue. Auto-signing out in{' '}
            <span className="font-bold text-foreground tabular-nums">{remaining === null ? '05:00' : format(remaining)}</span>.
          </p>
        </div>
        <p
          role="timer"
          aria-live={urgent ? 'assertive' : 'off'}
          aria-label="Time until automatic sign-out"
          className={`shrink-0 rounded-xl px-3 py-2 font-mono text-2xl font-black tabular-nums ${urgent ? 'bg-destructive text-destructive-foreground' : 'bg-secondary text-foreground'}`}
        >
          {remaining === null ? '05:00' : format(remaining)}
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <a
          href={activateHref}
          className="flex h-12 flex-1 items-center justify-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Activate Membership
        </a>
        <button
          type="button"
          onClick={() => void chooseFanMode()}
          disabled={pending}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          Continue in Fan Mode (Free — No Competing)
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  )
}
