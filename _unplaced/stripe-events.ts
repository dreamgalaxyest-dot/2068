import { and, eq, ne } from 'drizzle-orm'
import { db } from '@/lib/db'
import { userProfiles, type KycStatus } from '@/lib/db/schema'
import type { Db } from '@/lib/fintech/db'
import { creditDeposit } from '@/lib/fintech/wallet'

/** Structural subsets of the Stripe objects we read, so this module has no SDK dependency and is easy to test. */
export type CheckoutSessionLike = {
  id: string
  payment_status: string
  amount_total: number | null
  currency: string | null
  client_reference_id: string | null
  metadata: Record<string, string> | null
}

export type IdentitySessionLike = {
  id: string
  status: string
  metadata: Record<string, string> | null
}

export const WALLET_DEPOSIT_KIND = 'wallet_deposit'

/**
 * Credits a paid wallet-deposit Checkout Session. The credited amount is Stripe's own `amount_total`, never
 * a value from our metadata, and the session id is the idempotency key so retries cannot double-credit.
 * Sessions that are not wallet deposits (e.g. memberships) are ignored.
 */
export async function applyCheckoutCompleted(session: CheckoutSessionLike, database: Db = db) {
  if (session.metadata?.kind !== WALLET_DEPOSIT_KIND) return { handled: false as const }
  if (session.payment_status !== 'paid') return { handled: false as const, reason: 'unpaid' }
  const userId = session.client_reference_id ?? session.metadata?.userId
  if (!userId) return { handled: false as const, reason: 'no_user' }
  if (session.currency?.toLowerCase() !== 'usd' || !session.amount_total) return { handled: false as const, reason: 'bad_amount' }

  const { credited } = await creditDeposit(
    { userId, cents: session.amount_total, idempotencyKey: `stripe:${session.id}`, metadata: { checkoutSessionId: session.id } },
    database,
  )
  return { handled: true as const, credited }
}

const identityStatus = (status: string): KycStatus | null => {
  if (status === 'verified') return 'verified'
  if (status === 'processing') return 'pending'
  return null
}

/** Mirrors a Stripe Identity outcome onto the arena profile. A verified profile is never downgraded. */
export async function applyIdentityVerification(session: IdentitySessionLike, database: Db = db) {
  const userId = session.metadata?.userId
  const next = identityStatus(session.status)
  if (!userId || !next) return { updated: false }
  const [profile] = await database.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1)
  if (!profile || profile.kycStatus === 'verified') return { updated: false }
  // The guard lives in the UPDATE so an out-of-order "processing" event can never overwrite "verified".
  const updated = await database
    .update(userProfiles)
    .set({ kycStatus: next, stripeIdentitySessionId: session.id, updatedAt: new Date() })
    .where(and(eq(userProfiles.userId, userId), ne(userProfiles.kycStatus, 'verified')))
    .returning({ userId: userProfiles.userId })
  return { updated: updated.length > 0 }
}
