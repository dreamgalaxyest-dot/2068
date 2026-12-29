import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { parsePositiveCents } from '@/lib/fintech/money'
import { MAX_DEPOSIT_CENTS, MIN_DEPOSIT_CENTS } from '@/lib/fintech/policy'
import { ensureProfile } from '@/lib/fintech/profiles'
import { WALLET_DEPOSIT_KIND } from '@/lib/fintech/stripe-events'
import { getStripe, isStripeConfigured } from '@/lib/stripe-runtime'

export const dynamic = 'force-dynamic'

/** Starts a hosted Stripe Checkout for a wallet deposit. The wallet is credited only by the verified webhook. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    if (!isStripeConfigured()) throw new FintechError(503, 'Payments are not configured.', 'stripe_unconfigured')
    const body = await readJson(request)
    const cents = parsePositiveCents(body.amount, MAX_DEPOSIT_CENTS)
    if (cents < MIN_DEPOSIT_CENTS) throw new FintechError(400, 'The minimum deposit is $5.00.', 'below_minimum')
    await ensureProfile(user)

    const origin = new URL(request.url).origin
    const stripe = await getStripe()
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: user.id,
      customer_email: user.email,
      line_items: [
        {
          quantity: 1,
          price_data: { currency: 'usd', unit_amount: cents, product_data: { name: 'Dream Galaxy wallet deposit' } },
        },
      ],
      metadata: { kind: WALLET_DEPOSIT_KIND, userId: user.id },
      success_url: `${origin}/wallet?deposit=success`,
      cancel_url: `${origin}/wallet?deposit=cancelled`,
    })
    if (!session.url) throw new FintechError(502, 'Stripe did not return a checkout link.', 'stripe_error')
    return { url: session.url }
  })
}
