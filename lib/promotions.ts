import 'server-only'
import { pool } from '@/lib/db'

export const PROMO_PAYMENT_LINK = 'https://buy.stripe.com/bJe6oI2z59Ac3Qd1wKco007'
export const PROMO_REF_PREFIX = 'promo_'
export const PROMO_PRICE_CENTS = 1000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type SessionLike = {
  client_reference_id?: string | null
  payment_status?: string | null
  amount_total?: number | null
  currency?: string | null
}

/**
 * Turns on the weekly promotion for a match ticket once its $10 payment-link checkout is paid. The ticket id
 * travels in the checkout's client_reference_id; the amount and currency are checked so a different price
 * cannot unlock it. Repeat deliveries change nothing.
 */
export async function applyPromotionPayment(session: SessionLike) {
  const ref = session.client_reference_id ?? ''
  if (!ref.startsWith(PROMO_REF_PREFIX)) return { handled: false as const }
  if (session.payment_status !== 'paid') return { handled: false as const, reason: 'unpaid' }
  if (session.currency?.toLowerCase() !== 'usd' || session.amount_total !== PROMO_PRICE_CENTS) {
    return { handled: false as const, reason: 'bad_amount' }
  }
  const matchId = ref.slice(PROMO_REF_PREFIX.length)
  if (!UUID.test(matchId)) return { handled: false as const, reason: 'bad_reference' }

  const res = await pool.query(
    `UPDATE match_tickets SET is_promoted = TRUE WHERE match_id = $1 AND is_promoted = FALSE`,
    [matchId],
  )
  return { handled: true as const, promoted: (res.rowCount ?? 0) > 0 }
}
