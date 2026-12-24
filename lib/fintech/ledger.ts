import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { ledgerTransactions, wallets, type LedgerAccount, type LedgerTransactionType } from '@/lib/db/schema'
import { isCheckViolation, type Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { centsFromDb, dbMoney } from '@/lib/fintech/money'

export type Balances = { available: number; escrow: number; cloutbucks: number }

export type Leg = {
  walletId: string | null
  account: LedgerAccount
  /** Signed: positive increases the account, negative decreases it. */
  cents: number
  balanceAfterCents?: number
}

/**
 * Applies signed deltas to a wallet and returns the new balances. Callers must hold the wallet row lock
 * (SELECT ... FOR UPDATE) and have checked business rules; the table CHECK constraints are the backstop.
 */
export async function adjustWallet(tx: Tx, walletId: string, delta: Partial<Balances>): Promise<Balances> {
  try {
    const [row] = await tx
      .update(wallets)
      .set({
        availableBalance: sql`${wallets.availableBalance} + ${dbMoney(delta.available ?? 0)}::numeric`,
        escrowLockedBalance: sql`${wallets.escrowLockedBalance} + ${dbMoney(delta.escrow ?? 0)}::numeric`,
        cloutbucksBalance: sql`${wallets.cloutbucksBalance} + ${dbMoney(delta.cloutbucks ?? 0)}::numeric`,
        updatedAt: new Date(),
      })
      .where(eq(wallets.id, walletId))
      .returning({
        available: wallets.availableBalance,
        escrow: wallets.escrowLockedBalance,
        cloutbucks: wallets.cloutbucksBalance,
      })
    if (!row) throw new FintechError(404, 'Wallet not found.', 'wallet_missing')
    return { available: centsFromDb(row.available), escrow: centsFromDb(row.escrow), cloutbucks: centsFromDb(row.cloutbucks) }
  } catch (error) {
    if (isCheckViolation(error)) throw new FintechError(409, 'Insufficient funds.', 'insufficient_funds')
    throw error
  }
}

export async function ledgerKeyExists(tx: Tx, idempotencyKey: string): Promise<boolean> {
  const rows = await tx
    .select({ id: ledgerTransactions.id })
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.idempotencyKey, idempotencyKey))
    .limit(1)
  return rows.length > 0
}

/**
 * Writes one balanced journal entry (all legs sum to zero). Run it inside the same transaction as the
 * balance updates so both commit or roll back together.
 */
export async function postJournal(
  tx: Tx,
  entry: {
    type: LedgerTransactionType
    legs: Leg[]
    matchId?: string | null
    idempotencyKey?: string
    metadata?: Record<string, unknown>
  },
): Promise<string> {
  const total = entry.legs.reduce((sum, leg) => sum + leg.cents, 0)
  if (total !== 0) throw new FintechError(500, 'Unbalanced ledger entry.', 'ledger_unbalanced')
  const groupId = randomUUID()
  await tx.insert(ledgerTransactions).values(
    entry.legs.map((leg, index) => ({
      groupId,
      leg: index,
      walletId: leg.walletId,
      account: leg.account,
      transactionType: entry.type,
      amount: dbMoney(leg.cents),
      balanceAfter: leg.balanceAfterCents === undefined ? null : dbMoney(leg.balanceAfterCents),
      matchId: entry.matchId ?? null,
      idempotencyKey: entry.idempotencyKey ?? null,
      metadata: entry.metadata ?? null,
    })),
  )
  return groupId
}
