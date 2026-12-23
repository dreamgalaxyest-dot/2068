import { and, eq, gt, sql } from 'drizzle-orm'
import { verifyCurrentPassword } from '@/lib/account-deletion'
import { db } from '@/lib/db'
import { ledgerTransactions, userProfiles, withdrawals } from '@/lib/db/schema'
import type { Db, Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { adjustWallet, postJournal } from '@/lib/fintech/ledger'
import { centsFromDb, dbMoney, formatCents, parsePositiveCents } from '@/lib/fintech/money'
import { DEPOSIT_HOLD_DAYS, MAX_WITHDRAWAL_CENTS, MIN_WITHDRAWAL_CENTS } from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'
import { lockWallet } from '@/lib/fintech/wallet'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/

export function isPayPalConfigured(): boolean {
  return Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET)
}

const paypalBase = () => (process.env.PAYPAL_ENV === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com')

async function accessToken(): Promise<string> {
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64')
  const response = await fetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    cache: 'no-store',
  })
  if (!response.ok) throw new PayPalRejected('PayPal authentication failed.')
  const { access_token } = (await response.json()) as { access_token: string }
  return access_token
}

/** PayPal definitively refused the request, so no money moved and the debit can be reversed. */
class PayPalRejected extends Error {}

/** Changing where payouts go requires the current password, so a stolen session alone cannot redirect them. */
export async function linkPaypalEmail(user: ArenaUser, rawEmail: unknown, password: unknown, database: Db = db) {
  if (typeof rawEmail !== 'string' || !EMAIL.test(rawEmail.trim())) throw new FintechError(400, 'Enter a valid PayPal email.', 'invalid_input')
  await verifyCurrentPassword(password)
  await ensureProfile(user, database)
  await database
    .update(userProfiles)
    .set({ paypalPayoutEmail: rawEmail.trim().toLowerCase(), updatedAt: new Date() })
    .where(eq(userProfiles.userId, user.id))
  return { linked: true }
}

/**
 * Pays winnings out to the player's linked PayPal account. The wallet debit and ledger entry commit first,
 * then PayPal is called with the withdrawal id as its batch id (so a retry cannot pay twice). A definite
 * PayPal rejection reverses the debit; an unknown outcome (network failure) stays "processing" for review.
 * Platform fees are never part of a payout: they were booked to platform revenue at settlement time.
 */
export async function requestWithdrawal(user: ArenaUser, rawAmount: unknown, database: Db = db) {
  if (!isPayPalConfigured()) throw new FintechError(503, 'PayPal payouts are not configured.', 'paypal_unconfigured')
  const cents = parsePositiveCents(rawAmount, MAX_WITHDRAWAL_CENTS)
  if (cents < MIN_WITHDRAWAL_CENTS) throw new FintechError(400, 'The minimum withdrawal is $1.00.', 'below_minimum')
  await ensureProfile(user, database)

  const withdrawal = await database.transaction(async (tx) => {
    const [profile] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, user.id)).limit(1)
    if (!profile || profile.kycStatus !== 'verified') throw new FintechError(403, 'Verify your identity before withdrawing.', 'kyc_required')
    if (!profile.paypalPayoutEmail) throw new FintechError(409, 'Link a PayPal email before withdrawing.', 'paypal_not_linked')

    const wallet = await lockWallet(tx, user.id)
    const availableCents = centsFromDb(wallet.availableBalance)
    if (availableCents < cents) throw new FintechError(409, 'Insufficient funds.', 'insufficient_funds')
    const withdrawableCents = Math.max(0, availableCents - (await recentDepositCents(tx, wallet.id)))
    if (withdrawableCents < cents) {
      throw new FintechError(
        409,
        `Card deposits can be withdrawn after ${DEPOSIT_HOLD_DAYS} days. You can withdraw up to ${formatCents(withdrawableCents)} right now.`,
        'deposit_hold',
      )
    }

    const [row] = await tx
      .insert(withdrawals)
      .values({ userId: user.id, amount: dbMoney(cents), paypalEmail: profile.paypalPayoutEmail })
      .returning()
    const balances = await adjustWallet(tx, wallet.id, { available: -cents })
    await postJournal(tx, {
      type: 'withdrawal',
      idempotencyKey: `withdrawal:${row.id}`,
      metadata: { withdrawalId: row.id },
      legs: [
        { walletId: wallet.id, account: 'available', cents: -cents, balanceAfterCents: balances.available },
        { walletId: null, account: 'external', cents },
      ],
    })
    return row
  })

  try {
    const token = await accessToken()
    const response = await fetch(`${paypalBase()}/v1/payments/payouts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender_batch_header: { sender_batch_id: withdrawal.id, email_subject: 'Your Dream Galaxy payout' },
        items: [
          {
            recipient_type: 'EMAIL',
            receiver: withdrawal.paypalEmail,
            amount: { value: withdrawal.amount, currency: 'USD' },
            sender_item_id: withdrawal.id,
            note: 'Dream Galaxy EST winnings',
          },
        ],
      }),
      cache: 'no-store',
    })
    if (!response.ok) {
      const detail = (await response.json().catch(() => null)) as { message?: string } | null
      // Only a definitive client error proves no payout was created. 5xx, 408 and 429 may have succeeded on
      // PayPal's side, so they fall through to the "processing" branch and are reconciled by sender_batch_id.
      const definitive = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429
      if (definitive) throw new PayPalRejected(detail?.message ?? `PayPal returned ${response.status}.`)
      throw new Error(`PayPal outcome unknown (${response.status}).`)
    }
    const body = (await response.json()) as { batch_header?: { payout_batch_id?: string } }
    await database
      .update(withdrawals)
      .set({ status: 'sent', paypalBatchId: body.batch_header?.payout_batch_id ?? null, updatedAt: new Date() })
      .where(eq(withdrawals.id, withdrawal.id))
    return { withdrawalId: withdrawal.id, status: 'sent' as const }
  } catch (error) {
    if (error instanceof PayPalRejected) {
      await reverseWithdrawal(withdrawal.id, user.id, cents, error.message, database)
      throw new FintechError(502, 'PayPal could not send this payout. Your balance was restored.', 'paypal_rejected')
    }
    await database
      .update(withdrawals)
      .set({ error: 'PayPal outcome unknown; needs reconciliation.', updatedAt: new Date() })
      .where(eq(withdrawals.id, withdrawal.id))
    return { withdrawalId: withdrawal.id, status: 'processing' as const }
  }
}

/** Card deposits credited inside the hold window. They stay out of withdrawals until they could no longer be charged back early. */
async function recentDepositCents(tx: Tx, walletId: string): Promise<number> {
  const since = new Date(Date.now() - DEPOSIT_HOLD_DAYS * 24 * 60 * 60 * 1000)
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${ledgerTransactions.amount}), 0)` })
    .from(ledgerTransactions)
    .where(
      and(
        eq(ledgerTransactions.walletId, walletId),
        eq(ledgerTransactions.transactionType, 'deposit'),
        eq(ledgerTransactions.account, 'available'),
        gt(ledgerTransactions.createdAt, since),
      ),
    )
  return centsFromDb(row?.total ?? '0')
}

async function reverseWithdrawal(withdrawalId: string, userId: string, cents: number, reason: string, database: Db) {
  await database.transaction(async (tx) => {
    const wallet = await lockWallet(tx, userId)
    const [row] = await tx.select().from(withdrawals).where(eq(withdrawals.id, withdrawalId)).for('update').limit(1)
    if (!row || row.status !== 'processing') return
    const balances = await adjustWallet(tx, wallet.id, { available: cents })
    await postJournal(tx, {
      type: 'withdrawal',
      idempotencyKey: `withdrawal-reversal:${withdrawalId}`,
      metadata: { withdrawalId, reversal: true },
      legs: [
        { walletId: wallet.id, account: 'available', cents, balanceAfterCents: balances.available },
        { walletId: null, account: 'external', cents: -cents },
      ],
    })
    await tx.update(withdrawals).set({ status: 'failed', error: reason.slice(0, 300), updatedAt: new Date() }).where(eq(withdrawals.id, withdrawalId))
  })
}
