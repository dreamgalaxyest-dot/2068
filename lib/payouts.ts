import 'server-only'
import { store, isStoreConfigured, type DocumentData } from '@/lib/db/doc-store'
import { requireStaffRole } from '@/lib/roles'
import { HttpError, type SessionUser } from '@/lib/session'
import { logAudit } from '@/lib/audit'
import { getStripe, isStripeConfigured } from '@/lib/stripe-runtime'
import { trustedRequestOrigin } from '@/lib/site-url'

const ID = /^[A-Za-z0-9]{1,64}$/
export const MAX_PAYOUT_CENTS = 500_000

export type PayoutAccount = { stripeAccountId: string; payoutsEnabled: boolean; detailsSubmitted: boolean; linkedAt: string }
export type PayoutStatus = 'pending' | 'approved' | 'processing' | 'sent' | 'failed'
export type PayoutEntry = {
  id: string
  userId: string
  userTag: string
  amountCents: number
  note: string
  status: PayoutStatus
  error: string | null
  transferId: string | null
  createdAt: string
}

const STATUSES: readonly PayoutStatus[] = ['pending', 'approved', 'processing', 'sent', 'failed']

/** Payouts and creator earnings run only through Stripe & Stripe Connect. */
export function isStripePayoutsConfigured(): boolean {
  return isStripeConfigured()
}

function requireDb() {
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
  return store()
}

const iso = (d: DocumentData | undefined) => d?.linkedAt?.toDate?.().toISOString() ?? ''

/** Reads the user's Stripe Connect account. Legacy payout fields are ignored. */
export async function getPayoutAccount(userId: string): Promise<PayoutAccount | null> {
  if (!isStoreConfigured()) return null
  const doc = (await store().collection('payoutAccounts').doc(userId).get()).data()
  const accountId = typeof doc?.stripeAccountId === 'string' ? doc.stripeAccountId : null
  if (!accountId) return null
  return {
    stripeAccountId: accountId,
    payoutsEnabled: doc?.payoutsEnabled === true,
    detailsSubmitted: doc?.detailsSubmitted === true,
    linkedAt: iso(doc),
  }
}

/** Creates (once) a Stripe Connect Express account and returns a fresh onboarding link. */
export async function startStripeConnectOnboarding(user: SessionUser): Promise<{ url: string }> {
  const db = requireDb()
  const stripe = await getStripe()
  const ref = db.collection('payoutAccounts').doc(user.id)
  const existing = (await ref.get()).data()
  let accountId = typeof existing?.stripeAccountId === 'string' ? existing.stripeAccountId : null
  if (!accountId) {
    const account = await stripe.accounts.create(
      { type: 'express', email: user.email, metadata: { userId: user.id }, capabilities: { transfers: { requested: true } } },
      { idempotencyKey: `connect-account:${user.id}` },
    )
    accountId = account.id
    await ref.set({ userId: user.id, stripeAccountId: account.id, linkedAt: new Date() }, { merge: true })
  }
  const origin = await trustedRequestOrigin()
  const link = await stripe.accountLinks.create({
    account: accountId,
    type: 'account_onboarding',
    refresh_url: `${origin}/partners/activate?connect=refresh`,
    return_url: `${origin}/partners/activate?connect=return`,
  })
  return { url: link.url }
}

/** Refreshes cached Connect status from Stripe. 18+ and a completed 1099 tax profile are required by Stripe. */
export async function refreshConnectStatus(user: SessionUser): Promise<PayoutAccount | null> {
  const account = await getPayoutAccount(user.id)
  if (!account) return null
  const stripe = await getStripe()
  const remote = await stripe.accounts.retrieve(account.stripeAccountId)
  await requireDb()
    .collection('payoutAccounts')
    .doc(user.id)
    .set(
      { payoutsEnabled: remote.payouts_enabled === true, detailsSubmitted: remote.details_submitted === true, updatedAt: new Date() },
      { merge: true },
    )
  return getPayoutAccount(user.id)
}

export async function unlinkPayoutAccount(user: SessionUser): Promise<void> {
  const db = requireDb()
  const ref = db.collection('payoutAccounts').doc(user.id)
  const data = (await ref.get()).data()
  // Keeps the Stripe Connect account id so onboarding history is not lost; clears cached status.
  if (typeof data?.stripeAccountId === 'string') {
    await ref.set({ payoutsEnabled: false, detailsSubmitted: false, updatedAt: new Date() }, { merge: true })
  } else {
    await ref.delete()
  }
}

function entryFrom(id: string, d: DocumentData): PayoutEntry {
  return {
    id,
    userId: String(d.userId ?? ''),
    userTag: String(d.userTag ?? ''),
    amountCents: Number(d.amountCents ?? 0),
    note: String(d.note ?? ''),
    status: STATUSES.find((s) => s === d.status) ?? 'pending',
    error: typeof d.error === 'string' ? d.error : null,
    transferId: typeof d.transferId === 'string' ? d.transferId : typeof d.stripeTransferId === 'string' ? d.stripeTransferId : null,
    createdAt: d.createdAt?.toDate?.().toISOString() ?? '',
  }
}

export async function listPayouts(limit = 50): Promise<PayoutEntry[]> {
  if (!isStoreConfigured()) return []
  const snap = await store().collection('payouts').orderBy('createdAt', 'desc').limit(limit).get()
  return snap.docs.map((doc) => entryFrom(doc.id, doc.data()))
}

export async function createPayoutEntry(actor: SessionUser, raw: { tag: unknown; amount: unknown; note: unknown }): Promise<void> {
  await requireStaffRole(actor, 'super')
  const db = requireDb()
  const tag = typeof raw.tag === 'string' ? raw.tag.trim() : ''
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 140) : ''
  const cents = Math.round(Number(raw.amount) * 100)
  if (!/^[A-Za-z0-9_]{3,20}$/.test(tag)) throw new HttpError(400, 'Enter a valid username.')
  if (!Number.isFinite(cents) || cents < 100 || cents > MAX_PAYOUT_CENTS) {
    throw new HttpError(400, `Amount must be between $1.00 and $${MAX_PAYOUT_CENTS / 100}.`)
  }
  const owner = (await db.collection('usernames').doc(tag.toLowerCase()).get()).data()?.userId
  if (typeof owner !== 'string') throw new HttpError(404, 'No player has that username.')
  const ref = await db.collection('payouts').add({
    userId: owner,
    userTag: tag,
    amountCents: cents,
    note,
    status: 'pending',
    createdBy: actor.id,
    createdAt: new Date(),
  })
  await logAudit(actor, 'payout.create', { id: ref.id, tag, cents })
}

/** Moves a payout between review states. Only `pending -> approved|failed` and recovery of stuck payouts are allowed. */
export async function reviewPayout(actor: SessionUser, id: string, to: 'approved' | 'failed' | 'sent'): Promise<void> {
  await requireStaffRole(actor, 'super')
  if (!ID.test(id)) throw new HttpError(400, 'Invalid payout.')
  const ref = requireDb().collection('payouts').doc(id)
  await store().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) throw new HttpError(404, 'Payout not found.')
    const from = snap.data()?.status
    const allowed =
      (from === 'pending' && (to === 'approved' || to === 'failed')) ||
      (from === 'approved' && to === 'failed') ||
      (from === 'processing' && (to === 'approved' || to === 'sent'))
    if (!allowed) throw new HttpError(400, `A ${from} payout cannot be marked ${to}.`)
    // Two-person rule: whoever queued a payout cannot also approve it.
    if (to === 'approved' && snap.data()?.createdBy === actor.id) {
      throw new HttpError(403, 'A different super admin must approve a payout you created.')
    }
    tx.update(ref, { status: to, reviewedBy: actor.id, updatedAt: new Date() })
  })
  await logAudit(actor, `payout.${to}`, { id })
}

export type PayoutRun = { skipped?: string; submitted: number; held: number; batchId?: string }

/**
 * Sends approved payouts as Stripe Connect transfers. Entries are claimed atomically before the API call,
 * and each transfer uses the payout id as its idempotency key so a retry cannot pay twice. Players without
 * an enabled Stripe Connect account (onboarding and 1099 tax details incomplete) stay approved.
 */
export async function runPayouts(): Promise<PayoutRun> {
  if (!isStripePayoutsConfigured()) return { skipped: 'Stripe credentials are not configured.', submitted: 0, held: 0 }
  const db = requireDb()
  const stripe = await getStripe()
  const approved = await db.collection('payouts').where('status', '==', 'approved').limit(200).get()

  const ready: { id: string; accountId: string; cents: number; note: string }[] = []
  let held = 0
  for (const doc of approved.docs) {
    const d = doc.data()
    const account = await getPayoutAccount(String(d.userId))
    if (!account || !account.payoutsEnabled) {
      held++
      continue
    }
    const claimed = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(doc.ref)
      if (fresh.data()?.status !== 'approved') return false
      tx.update(doc.ref, { status: 'processing', updatedAt: new Date() })
      return true
    })
    if (claimed) ready.push({ id: doc.id, accountId: account.stripeAccountId, cents: Number(d.amountCents), note: String(d.note ?? '') })
  }
  if (!ready.length) return { submitted: 0, held }

  let sent = 0
  for (const r of ready) {
    const ref = db.collection('payouts').doc(r.id)
    try {
      const transfer = await stripe.transfers.create(
        {
          amount: r.cents,
          currency: 'usd',
          destination: r.accountId,
          description: r.note || 'Dream Galaxy EST payout',
          metadata: { payoutId: r.id },
        },
        { idempotencyKey: `payout:${r.id}` },
      )
      await ref.update({ status: 'sent', transferId: transfer.id, error: null, updatedAt: new Date() })
      sent++
    } catch (error) {
      const status = (error as { statusCode?: number; type?: string } | null)?.statusCode
      // Only a definitive 4xx refusal proves no transfer exists. Other failures stay "processing" for review.
      if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        await ref.update({ status: 'approved', error: `Stripe refused the transfer (${status}).`, updatedAt: new Date() })
        held++
      } else {
        console.error('[payouts] transfer outcome unknown', status)
        await ref.update({ error: 'Outcome unknown. Check Stripe before re-queueing.', updatedAt: new Date() })
      }
    }
  }
  return { submitted: sent, held }
}
