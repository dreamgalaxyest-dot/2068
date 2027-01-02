'use client'

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import {
  cancelSubscriptionAction,
  refreshIdentityAction,
  refreshPayoutStatusAction,
  startIdentityAction,
  startStripePayoutAction,
} from '@/app/actions/billing'
import { Button } from '@/components/ui/button'

function useRun() {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const run = (work: () => Promise<{ error?: string } | undefined>) => {
    setError(null)
    start(async () => {
      const result = await work()
      if (result?.error) setError(result.error)
    })
  }
  return { pending, error, run }
}

const ErrorLine = ({ error }: { error: string | null }) =>
  error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null

export function CancelButton({ cancelling }: { cancelling: boolean }) {
  const { pending, error, run } = useRun()
  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" disabled={pending} onClick={() => run(() => cancelSubscriptionAction(!cancelling))} className="self-start px-4">
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        {cancelling ? 'Keep my subscription' : 'Cancel at period end'}
      </Button>
      <ErrorLine error={error} />
    </div>
  )
}

/** Starts Stripe Connect onboarding. Replaces the old PayPal email form. */
export function StripePayoutButton({ connected, payoutsEnabled }: { connected: boolean; payoutsEnabled: boolean }) {
  const { pending, error, run } = useRun()
  const refresh = useRun()

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          className="px-4"
          onClick={() =>
            run(async () => {
              const result = await startStripePayoutAction()
              if ('url' in result) {
                window.location.assign(result.url)
                return undefined
              }
              return result
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {payoutsEnabled ? 'Manage Stripe payouts' : connected ? 'Continue Stripe onboarding' : 'Set up Stripe payouts'}
        </Button>
        {connected && !payoutsEnabled ? (
          <Button variant="outline" disabled={refresh.pending} className="px-4" onClick={() => refresh.run(() => refreshPayoutStatusAction())}>
            {refresh.pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Check payout status
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {payoutsEnabled
          ? 'Stripe Connect payout account is active.'
          : connected
            ? 'Stripe Connect setup is started. Finish onboarding and add your 1099 tax details in Stripe.'
            : 'No Stripe Connect payout account yet.'}
      </p>
      <ErrorLine error={error ?? refresh.error} />
    </div>
  )
}

export function IdentityControls({ status }: { status: 'none' | 'pending' | 'verified' }) {
  const { pending, error, run } = useRun()
  if (status === 'verified') return null
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          className="px-4"
          onClick={() =>
            run(async () => {
              const result = await startIdentityAction()
              if ('url' in result) {
                window.open(result.url, '_blank', 'noopener,noreferrer')
                return undefined
              }
              return result
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {status === 'pending' ? 'Resume verification' : 'Verify identity'}
        </Button>
        {status === 'pending' ? (
          <Button variant="outline" disabled={pending} className="px-4" onClick={() => run(() => refreshIdentityAction())}>
            Check status
          </Button>
        ) : null}
      </div>
      <ErrorLine error={error} />
    </div>
  )
}
