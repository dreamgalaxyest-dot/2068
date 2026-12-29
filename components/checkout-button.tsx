'use client'

import { useState, useTransition } from 'react'
import { Loader2, Lock, ShieldCheck } from 'lucide-react'
import { startHostedCheckout } from '@/app/actions/stripe'
import { cn } from '@/lib/utils'

export type CheckoutTarget =
  | { kind: 'plan'; planId: 'monthly' | 'yearly' }
  | { kind: 'deposit'; dollars: number }

type Props = {
  target: CheckoutTarget
  label: string
  /** Shown beside the label, for example "$30". */
  price?: string
  className?: string
}

async function startDeposit(dollars: number): Promise<string> {
  const response = await fetch('/api/payments/stripe/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: dollars }),
  })
  const data = (await response.json().catch(() => null)) as { url?: string; error?: string } | null
  if (!response.ok || !data?.url) throw new Error(data?.error ?? 'Could not start checkout. Try again.')
  return data.url
}

/** Branded Stripe checkout trigger. Sends the player to Stripe's hosted page; fulfilment happens only in the verified webhook. */
export function CheckoutButton({ target, label, price, className }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function begin() {
    setError(null)
    startTransition(async () => {
      try {
        let url: string
        if (target.kind === 'plan') {
          const result = await startHostedCheckout(target.planId)
          if ('error' in result) throw new Error(result.error)
          url = result.url
        } else {
          url = await startDeposit(target.dollars)
        }
        window.location.assign(url)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not start checkout. Try again.')
      }
    })
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <button
        type="button"
        onClick={begin}
        disabled={pending}
        aria-busy={pending}
        className="ps-btn w-full justify-between gap-3 px-5"
      >
        <span className="flex items-center gap-2">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Lock className="size-4" aria-hidden />}
          {pending ? 'Opening secure checkout' : label}
        </span>
        {price ? <span className="tabular-nums">{price}</span> : null}
      </button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-accent" aria-hidden />
        Encrypted checkout by Stripe
      </p>
      {error ? (
        <p role="alert" className="text-center text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
