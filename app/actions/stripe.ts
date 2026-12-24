'use server'

import { prepareCheckout, PLANS, isPlanId, type PlanId } from '@/lib/billing'
import { getSessionUser, HttpError } from '@/lib/session'
import { stripe } from '@/lib/stripe'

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

export async function startCheckoutSession(productId: string) {
  const user = await getSessionUser()
  if (!user) throw new HttpError(401, 'Sign in to start checkout.')
  // Implement your product catalog lookup.
  const product = await getProduct(productId)
  const { customer, remainingDays, idempotencyKey } = await prepareCheckout(user, product.id)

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

  if (!session.client_secret) throw new HttpError(502, 'Could not start checkout.')
  return session.client_secret
}
