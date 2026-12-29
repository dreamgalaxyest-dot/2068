'use client'

import { useCallback, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  EmbeddedCheckout,
  EmbeddedCheckoutProvider
} from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { startCheckoutSession } from '@/app/actions/stripe'
import { normalizeStripeEnvValue } from '@/lib/stripe-env'

const publishableKey = normalizeStripeEnvValue(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '')
const stripePromise = publishableKey ? loadStripe(publishableKey) : null

export default function Checkout({ productId }: { productId: string }) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)

  const fetchClientSecret = useCallback(async () => {
    setError(null)
    setCompleted(false)
    const result = await startCheckoutSession(productId)
    if ('error' in result) {
      setError(result.error)
      throw new Error(result.error)
    }
    return result.clientSecret
  }, [productId])

  const handleComplete = useCallback(() => {
    setCompleted(true)
    router.refresh()
  }, [router])

  const options = useMemo(
    () => ({ fetchClientSecret, onComplete: handleComplete }),
    [fetchClientSecret, handleComplete],
  )

  if (!stripePromise) {
    return <p>Membership checkout is not configured yet.</p>
  }

  return (
    <div id="checkout">
      {error ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {completed ? (
        <p role="status" className="mb-3 text-sm text-emerald-400">
          Payment confirmed. Your membership will appear here as soon as Stripe finishes activating it; refresh the page if it is not shown yet.
        </p>
      ) : null}
      <EmbeddedCheckoutProvider stripe={stripePromise} options={options}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  )
}
