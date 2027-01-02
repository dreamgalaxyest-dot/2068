'use client'

import { useState, useTransition } from 'react'
import { Lock } from 'lucide-react'
import { acceptAgreementAction } from '@/app/actions/partners'

/**
 * Step 3 agreement gate: the existing Stripe checkout screen stays hidden until the partner ticks
 * the single 1099 Independent Contractor & 30-Day Seat Re-Qualification Agreement checkbox.
 */
export function CheckoutAgreementGate({ children, alreadyAccepted = false }: { children: React.ReactNode; alreadyAccepted?: boolean }) {
  const [checked, setChecked] = useState(alreadyAccepted)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function toggle(next: boolean) {
    setChecked(next)
    if (!next || alreadyAccepted) return
    start(async () => {
      const result = await acceptAgreementAction()
      if (result.error) setError(result.error)
    })
  }

  return (
    <div className="flex flex-col gap-5">
      <label className="flex items-start gap-3 rounded-xl border border-border bg-secondary/40 p-4 text-sm">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => toggle(e.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
        />
        <span>
          <span className="font-semibold">1099 Independent Contractor &amp; 30-Day Seat Re-Qualification Agreement</span>
          <span className="mt-1 block text-pretty text-muted-foreground">
            I confirm I am 18 or older, I am an independent contractor responsible for my own taxes, and my partner seat is
            re-qualified every 30 days against the roster minimums.
          </span>
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {pending ? <p className="text-xs text-muted-foreground">Saving agreement…</p> : null}
      {checked ? (
        children
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          <Lock className="size-4" aria-hidden="true" />
          Tick the agreement above to show the Page 3 Stripe checkout.
        </p>
      )}
    </div>
  )
}
