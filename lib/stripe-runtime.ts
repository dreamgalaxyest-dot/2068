import 'server-only'
import type Stripe from 'stripe'
import { HttpError } from '@/lib/session'

const LIVE_SECRET = /^(sk|rk)_live_/

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY)
}

/**
 * Membership checkout only runs against live Stripe. Returns a user-facing reason when a live key or the
 * webhook secret is missing (or a test key is configured), otherwise null.
 */
export function liveCheckoutProblem(): string | null {
  const secret = process.env.STRIPE_SECRET_KEY
  if (!secret) return 'Live payments are not set up yet: STRIPE_SECRET_KEY is missing.'
  if (!LIVE_SECRET.test(secret)) return 'Live payments are not set up yet: STRIPE_SECRET_KEY is a test key. Add your live key (sk_live_...).'
  const publishable = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  if (!publishable) return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing.'
  if (!publishable.startsWith('pk_live_')) {
    return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is a test key. Add your live key (pk_live_...).'
  }
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    return 'Live payments are not set up yet: STRIPE_WEBHOOK_SECRET is missing, so memberships could not be activated after payment.'
  }
  return null
}

export function assertLiveCheckout(): void {
  const problem = liveCheckoutProblem()
  if (problem) throw new HttpError(503, problem)
}

/** Test keys only ever see test events and live keys only live ones; anything else is rejected. */
export function eventMatchesKeyMode(livemode: boolean): boolean {
  const key = process.env.STRIPE_SECRET_KEY ?? ''
  return key.startsWith('sk_live_') || key.startsWith('rk_live_') ? livemode : !livemode
}

/**
 * Loads the official client only when a key is configured, so pages and builds stay healthy while
 * Stripe is not set up. The actual Stripe client remains the official export in lib/stripe.ts.
 */
export async function getStripe(): Promise<Stripe> {
  if (!isStripeConfigured()) throw new HttpError(503, 'Payments are not configured yet.')
  const { stripe } = await import('@/lib/stripe')
  return stripe
}
