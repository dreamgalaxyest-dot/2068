import { desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { ledgerTransactions, wallets } from '@/lib/db/schema'
import { isUniqueViolation, type Db, type Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { adjustWallet, ledgerKeyExists, postJournal } from '@/lib/fintech/ledger'
import { centsFromDb, dbMoney, formatCents, parsePositiveCents } from '@/lib/fintech/money'
import {
  CLOUTBUCKS_PER_DOLLAR,
  MAX_DEPOSIT_CENTS,
  MIN_DEPOSIT_CENTS,
  WALLET_FLOOR_CENTS,
} from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'

export type WalletSummary = {
  availableCents: number
  escrowLockedCents: number
  cloutbucksCents: number
  floorCents: number
  meetsFloor: boolean
}

/** Locks the user's wallet row for the rest of the transaction and returns it. */
export async function lockWallet(tx: Tx, userId: string) {
  const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, userId)).for('update').limit(1)
  if (!wallet) throw new FintechError(404, 'Wallet not found.', 'wallet_missing')
  return wallet
}

/** Mandatory floor: the available balance left after `spendCents` must still be at least $25.00. */
export function assertFloor(availableCents: number, spendCents = 0) {
  if (availableCents - spendCents < WALLET_FLOOR_CENTS) {
    throw new FintechError(
      402,
      `Your wallet must keep at least ${formatCents(WALLET_FLOOR_CENTS)} available. Add funds to continue.`,
      'wallet_floor',
    )
  }
}

export async function getWalletSummary(user: ArenaUser, database: Db = db) {
  const { wallet } = await ensureProfile(user, database)
  const availableCents = centsFromDb(wallet.availableBalance)
  const summary: WalletSummary = {
    availableCents,
    escrowLockedCents: centsFromDb(wallet.escrowLockedBalance),
    cloutbucksCents: centsFromDb(wallet.cloutbucksBalance),
    floorCents: WALLET_FLOOR_CENTS,
    meetsFloor: availableCents >= WALLET_FLOOR_CENTS,
  }
  const recent = await database
    .select({
      id: ledgerTransactions.id,
      type: ledgerTransactions.transactionType,
      account: ledgerTransactions.account,
      amount: ledgerTransactions.amount,
      matchId: ledgerTransactions.matchId,
      createdAt: ledgerTransactions.createdAt,
    })
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.walletId, wallet.id))
    .orderBy(desc(ledgerTransactions.id))
    .limit(25)
  return { wallet: summary, recent }
}

/**
 * Credits a verified card payment to the wallet. Idempotent on `idempotencyKey` (the Stripe object id), so
 * webhook retries and replays never double-credit.
 */
export async function creditDeposit(
  input: { userId: string; cents: number; idempotencyKey: string; metadata?: Record<string, unknown> },
  database: Db = db,
): Promise<{ credited: boolean }> {
  if (input.cents < MIN_DEPOSIT_CENTS || input.cents > MAX_DEPOSIT_CENTS) {
    throw new FintechError(400, 'Deposit amount is outside the allowed range.', 'invalid_amount')
  }
  try {
    return await database.transaction(async (tx) => {
      const wallet = await lockWallet(tx, input.userId)
      if (await ledgerKeyExists(tx, input.idempotencyKey)) return { credited: false }
      const balances = await adjustWallet(tx, wallet.id, { available: input.cents })
      await postJournal(tx, {
        type: 'deposit',
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        legs: [
          { walletId: wallet.id, account: 'available', cents: input.cents, balanceAfterCents: balances.available },
          { walletId: null, account: 'external', cents: -input.cents },
        ],
      })
      return { credited: true }
    })
  } catch (error) {
    // A concurrent replay lost the race on the unique idempotency key: the money is already credited.
    if (isUniqueViolation(error)) return { credited: false }
    throw error
  }
}

/** Converts available dollars into CloutBucks at the 2x rate. One-way; CloutBucks are not withdrawable. */
export async function convertToCloutbucks(user: ArenaUser, rawAmount: unknown, database: Db = db) {
  const cents = parsePositiveCents(rawAmount, MAX_DEPOSIT_CENTS)
  const { wallet: walletRow } = await ensureProfile(user, database)
  return database.transaction(async (tx) => {
    const wallet = await lockWallet(tx, walletRow.userId)
    if (centsFromDb(wallet.availableBalance) < cents) throw new FintechError(409, 'Insufficient funds.', 'insufficient_funds')
    const minted = cents * CLOUTBUCKS_PER_DOLLAR
    const balances = await adjustWallet(tx, wallet.id, { available: -cents, cloutbucks: minted })
    await postJournal(tx, {
      type: 'cloutbucks_convert',
      metadata: { rate: CLOUTBUCKS_PER_DOLLAR },
      legs: [
        { walletId: wallet.id, account: 'available', cents: -cents, balanceAfterCents: balances.available },
        { walletId: wallet.id, account: 'cloutbucks', cents: minted, balanceAfterCents: balances.cloutbucks },
        // CloutBucks are minted against dollars retained by the platform, so the entry balances through platform equity.
        { walletId: null, account: 'platform_revenue', cents: cents - minted },
      ],
    })
    return { availableCents: balances.available, cloutbucksCents: balances.cloutbucks, minted: dbMoney(minted) }
  })
}
