import 'server-only'
import type Stripe from 'stripe'
import { HttpError } from '@/lib/session'
import {
  isLiveStripePublishableKey,
  isLiveStripeSecretKey,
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
  if (secret.hasExtraFormatting) {
    return 'Live payments are not set up yet: STRIPE_SECRET_KEY has extra spaces or quotes. Paste only the raw live key (sk_live_...) in Vercel.'
  }
  if (isTestStripeSecretKey(secret.value)) {
    return 'Live payments are not set up yet: STRIPE_SECRET_KEY is a test key. Add your live key (sk_live_...).'
  }
  if (!isLiveStripeSecretKey(secret.value)) {
    return 'Live payments are not set up yet: STRIPE_SECRET_KEY is not a live secret key. Use the live key from Stripe (sk_live_... or rk_live_...).'
  }

  const publishable = readStripeEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY')
  if (!publishable.value) return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing.'
  if (publishable.hasExtraFormatting) {
    return 'Live payments are not set up yet: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY has extra spaces or quotes. Paste only the raw live key (pk_live_...) in Vercel and redeploy.'
  }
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
  if (webhook.hasExtraFormatting) {
    return 'Live payments are not set up yet: STRIPE_WEBHOOK_SECRET has extra spaces or quotes. Paste only the raw webhook secret (whsec_...) in Vercel.'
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
