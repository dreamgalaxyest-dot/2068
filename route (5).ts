/**
 * Alias for /api/webhooks/stripe. Stripe signs each endpoint with its own secret and the app reads one
 * STRIPE_WEBHOOK_SECRET, so both URLs share a single handler. Register either one, not both.
 */
export { POST } from '@/app/api/webhooks/stripe/route'

export const dynamic = 'force-dynamic'
