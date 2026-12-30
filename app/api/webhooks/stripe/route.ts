import { NextResponse } from 'next/server'
import { syncSubscription } from '@/lib/billing'
import { applyCheckoutCompleted, applyIdentityVerification } from '@/lib/fintech/stripe-events'
import { applyIdentitySession } from '@/lib/kyc'
import { applyPromotionPayment } from '@/lib/promotions'
import { eventMatchesKeyMode, getStripe, isStripeConfigured } from '@/lib/stripe-runtime'
import { readStripeEnv } from '@/lib/stripe-env'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const secret = readStripeEnv('STRIPE_WEBHOOK_SECRET').value
  if (!secret) return NextResponse.json({ error: 'Webhook is not configured.' }, { status: 503 })
  const signature = request.headers.get('stripe-signature')
  if (!signature) return NextResponse.json({ error: 'Missing signature.' }, { status: 400 })
  if (!isStripeConfigured()) return NextResponse.json({ error: 'Webhook is not configured.' }, { status: 503 })

  let event
  try {
    const stripe = await getStripe()
    event = stripe.webhooks.constructEvent(await request.text(), signature, secret)
  } catch {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 })
  }
  if (!eventMatchesKeyMode(event.livemode)) return NextResponse.json({ received: true, ignored: 'mode mismatch' })

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const sub = event.data.object.subscription
        const id = typeof sub === 'string' ? sub : sub?.id
        if (id) await syncSubscription(id)
        await applyCheckoutCompleted(event.data.object)
        await applyPromotionPayment(event.data.object)
        break
      }
      case 'checkout.session.async_payment_succeeded':
        await applyCheckoutCompleted(event.data.object)
        await applyPromotionPayment(event.data.object)
        break
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await syncSubscription(event.data.object.id)
        break
      case 'identity.verification_session.verified':
      case 'identity.verification_session.requires_input':
      case 'identity.verification_session.processing':
        await applyIdentitySession(event.data.object)
        await applyIdentityVerification(event.data.object)
        break
    }
  } catch (error) {
    console.error('[stripe-webhook] handler failed', event.type, error)
    // A non-2xx response makes Stripe retry; handlers are idempotent because they re-read Stripe state.
    return NextResponse.json({ error: 'Handler failed.' }, { status: 500 })
  }
  return NextResponse.json({ received: true })
}
