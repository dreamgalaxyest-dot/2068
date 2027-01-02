'use server'

import { headers } from 'next/headers'
import { prepareCheckout, PLANS, isPlanId, type PlanId } from '@/lib/billing'
import { checkoutErrorMessage, getStripe } from '@/lib/stripe-runtime'
import { getSessionUser, HttpError } from '@/lib/session'

type Product = {
  id: PlanId
  name: string
  description: string
  priceInCents: number
  interval: 'month' | 'year'
}

const PRODUCTS: Record<PlanId, Product> = {
  monthly: {
    id: 'monthly',
    name: 'Dream Galaxy EST Monthly',
    description: 'Monthly membership with a free first month, then billed monthly.',
    priceInCents: PLANS.monthly.amountCents,
    interval: PLANS.monthly.interval,
  },
  yearly: {
    id: 'yearly',
    name: 'Dream Galaxy EST Yearly',
    description: 'Yearly membership with a free first month, then billed yearly.',
    priceInCents: PLANS.yearly.amountCents,
    interval: PLANS.yearly.interval,
  },
}

async function getProduct(productId: string): Promise<Product> {
  if (!isPlanId(productId)) throw new HttpError(404, 'Choose the monthly or yearly membership plan.')
  return PRODUCTS[productId]
}

export type StartCheckoutResult = { clientSecret: string } | { error: string }

function logCheckoutFailure(error: unknown) {
  const e = error as { name?: unknown; type?: unknown; code?: unknown; requestId?: unknown; message?: unknown } | null
  console.error('[stripe-checkout] could not start checkout', {
    name: typeof e?.name === 'string' ? e.name : 'Error',
    type: typeof e?.type === 'string' ? e.type : undefined,
    code: typeof e?.code === 'string' ? e.code : undefined,
    requestId: typeof e?.requestId === 'string' ? e.requestId : undefined,
    message: typeof e?.message === 'string' ? e.message : undefined,
  })
}

export type StartHostedCheckoutResult = { url: string } | { error: string }

/** Branded checkout button flow: same subscription rules as the embedded form, but Stripe hosts the page. */
export async function startHostedCheckout(productId: string): Promise<StartHostedCheckoutResult> {
  try {
    const user = await getSessionUser()
    if (!user) throw new HttpError(401, 'Sign in to start checkout.')
    const product = await getProduct(productId)
    const { customer, remainingDays, idempotencyKey } = await prepareCheckout(user, product.id)
    const stripe = await getStripe()
    const requestHeaders = await headers()
    const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host')
    if (!host) throw new HttpError(400, 'Could not determine the site address.')
    const protocol = requestHeaders.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
    const origin = `${protocol}://${host}`

    const session = await stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: { name: product.name, description: product.description },
              unit_amount: product.priceInCents,
              recurring: { interval: product.interval },
            },
            quantity: 1,
          },
        ],
        customer,
        client_reference_id: user.id,
        metadata: { userId: user.id, plan: product.id },
        allowed_payment_method_types: ['card'],
        payment_method_collection: 'always',
        subscription_data: {
          metadata: { userId: user.id, plan: product.id },
          ...(remainingDays >= 2 ? { trial_period_days: remainingDays } : {}),
        },
        success_url: `${origin}/partners/activate?checkout=success`,
        cancel_url: `${origin}/partners/activate?checkout=cancelled`,
      },
      { idempotencyKey },
    )

    if (!session.url) throw new HttpError(502, 'Stripe did not return a checkout link. Try again.')
    return { url: session.url }
  } catch (error) {
    logCheckoutFailure(error)
    return { error: checkoutErrorMessage(error) }
  }
}

export async function startCheckoutSession(productId: string): Promise<StartCheckoutResult> {
  try {
    const user = await getSessionUser()
    if (!user) throw new HttpError(401, 'Sign in to start checkout.')
    // Implement your product catalog lookup.
    const product = await getProduct(productId)
    const { customer, remainingDays, idempotencyKey } = await prepareCheckout(user, product.id)
    const stripe = await getStripe()

    // Create Checkout Sessions from body params.
    const session = await stripe.checkout.sessions.create(
      {
        ui_mode: 'embedded',
        redirect_on_completion: 'never',
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: product.name,
                description: product.description,
              },
              unit_amount: product.priceInCents,
              recurring: { interval: product.interval },
            },
            quantity: 1,
          },
        ],
        mode: 'subscription',
        customer,
        client_reference_id: user.id,
        metadata: { userId: user.id, plan: product.id },
        allowed_payment_method_types: ['card'],
        payment_method_collection: 'always',
        subscription_data: {
          metadata: { userId: user.id, plan: product.id },
          // Stripe needs at least two days of trial; a shorter remainder is billed straight away.
          ...(remainingDays >= 2 ? { trial_period_days: remainingDays } : {}),
        },
      },
      { idempotencyKey },
    )

    if (!session.client_secret) throw new HttpError(502, 'Stripe did not return a checkout secret. Try again.')
    return { clientSecret: session.client_secret }
  } catch (error) {
    logCheckoutFailure(error)
    return { error: checkoutErrorMessage(error) }
  }
}
