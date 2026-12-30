'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { Loader2, Star } from 'lucide-react'
import { refreshQuota } from '@/hooks/use-quota'

const dollars = (cents: number) => `${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)} CB`

/**
 * Backs a player. The amount starts at the player's tier minimum and cannot be submitted below it; the
 * server enforces the same minimum, so this is a convenience and not the guard.
 */
export function BackPlayerControl({
  matchId,
  backedUserId,
  handle,
  tier,
  minCents,
  dark = true,
}: {
  matchId: string
  backedUserId: string
  handle: string
  tier: string
  minCents: number
  dark?: boolean
}) {
  const id = useId()
  const [amount, setAmount] = useState((minCents / 100).toFixed(minCents % 100 === 0 ? 0 : 2))
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const cents = Math.round(Number(amount) * 100)
  const belowMinimum = !Number.isFinite(cents) || cents < minCents

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (belowMinimum || pending) return
    setPending(true)
    setMessage(null)
    try {
      const res = await fetch('/api/cloutbook/back', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ matchId, backedUserId, amount: cents / 100, idempotencyKey: crypto.randomUUID() }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 401) {
        setMessage({ ok: false, text: 'Sign in to back a player.' })
        return
      }
      if (!res.ok) throw new Error(data?.error?.message ?? data?.error ?? 'Could not back this player.')
      setMessage({ ok: true, text: `Backed ${handle} for ${dollars(cents)}.` })
      void refreshQuota()
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not back this player.' })
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 flex flex-col gap-2 rounded-2xl bg-white/5 p-3">
      <p className={dark ? 'text-xs text-zinc-300' : 'text-xs text-muted-foreground'}>
        {tier} tier: minimum back is <strong className="text-white">{dollars(minCents)}</strong>
      </p>
      <div className="flex items-end gap-2">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor={id} className="text-xs font-semibold text-zinc-200">
            Amount (CloutBucks)
          </label>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={minCents / 100}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={belowMinimum}
            className="h-11 w-full rounded-lg border border-white/20 bg-black/40 px-3 text-sm text-white tabular-nums focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={belowMinimum || pending}
          className="flex h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-50"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Star className="size-4" aria-hidden />}
          Back {dollars(Math.max(cents || 0, 0))}
        </button>
      </div>
      {belowMinimum ? (
        <p role="alert" className="text-xs text-amber-300">
          {handle} is {tier} tier. The lowest back is {dollars(minCents)}.
        </p>
      ) : null}
      {message ? (
        <p role="status" className={message.ok ? 'text-xs text-emerald-300' : 'text-xs text-red-300'}>
          {message.text}
          {!message.ok && message.text.includes('Sign in') ? (
            <>
              {' '}
              <Link href="/sign-in" className="underline">
                Sign in
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </form>
  )
}
