import 'server-only'
import type Stripe from 'stripe'
import { HttpError } from '@/lib/session'
import {
  isLiveStripePublishableKey,
  isLiveStripeSecretKey,
  isStripeWebhookSecret,
  isTestStripePublishableKey,
  isTestStripeSecretKey,
  readStripeEnv,
} from '@/lib/stripe-env'

export function isStripeConfigured(): boolean {
  return Boolean(readStripeEnv('STRIPE_SECRET_KEY').value)
}

/**
 * Membership checkout only runs against live Stripe. Returns a user-facing reason when a live key or the
 * webhook secret is missing (or a test key is configured), otherwise null.
 */
export function liveCheckoutProblem(): string | null {
  const secret = readStripeEnv('STRIPE_SECRET_KEY')
  if (!secret.value) return 'Live payments are not set up yet: STRIPE_SECRET_KEY is missing.'
  if (isTestStripeSecretKey(secret.value)) {
    return 'Live payments are not set up yet: STRIPE_SECRET_KEY is a test key. Add your live key (sk_live_...).'
  }
  if (!isLiveStripeSecretKey(secret.value)) {
    return 'Live payments are not set up yet: STRIPE_SECRET_KEY is not a live secret key. Use the live key from Stripe (sk_live_... or rk_live_...).'
  }

  const publishable = readStripeEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY')
  if (!publishable.value) return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing.'
  if (isTestStripePublishableKey(publishable.value)) {
    return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is a test key. Add your live key (pk_live_...).'
  }
  if (!isLiveStripePublishableKey(publishable.value)) {
    return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not a live publishable key. Use the live key from Stripe (pk_live_...).'
  }

  const webhook = readStripeEnv('STRIPE_WEBHOOK_SECRET')
  if (!webhook.value) {
    return 'Live payments are not set up yet: STRIPE_WEBHOOK_SECRET is missing, so memberships could not be activated after payment.'
  }
  if (!isStripeWebhookSecret(webhook.value)) {
    return 'Live payments are not set up yet: STRIPE_WEBHOOK_SECRET is not a Stripe webhook signing secret. Copy the signing secret from the live webhook endpoint in Stripe (whsec_...).'
  }
  return null
}

export function assertLiveCheckout(): void {
  const problem = liveCheckoutProblem()
  if (problem) throw new HttpError(503, problem)
}

/** Converts Stripe setup failures into actionable messages without exposing key material. */
export function checkoutErrorMessage(error: unknown): string {
  if (error instanceof HttpError) return error.message
  const e = error as { message?: unknown; type?: unknown } | null
  const message = typeof e?.message === 'string' ? e.message : ''
  if (/No such customer/i.test(message)) {
    return 'Your saved Stripe customer no longer exists. Refresh this page to create a fresh one, then try again.'
  }
  if (/permission|restricted key|not authorized|does not have the required permissions/i.test(message)) {
    return 'The Stripe secret key cannot create Checkout Sessions, Customers, or Subscriptions. Grant those write permissions in Stripe, then try again.'
  }
  if (/test mode|livemode/i.test(message) && /key/i.test(message)) {
    return 'The Stripe publishable key and secret key are from different Stripe modes. Use both live keys in Vercel.'
  }
  if (/No such price|product/i.test(message)) {
    return 'Stripe rejected the membership price. Confirm the Stripe account is active for live charges, then try again.'
  }
  return 'Stripe could not start checkout. Confirm the Stripe account is active for live charges and can create customers and subscriptions, then try again.'
}

/** Test keys only ever see test events and live keys only live ones; anything else is rejected. */
export function eventMatchesKeyMode(livemode: boolean): boolean {
  const key = readStripeEnv('STRIPE_SECRET_KEY').value
  if (isLiveStripeSecretKey(key)) return livemode
  if (isTestStripeSecretKey(key)) return !livemode
  return false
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
