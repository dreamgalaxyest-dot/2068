import 'server-only'
import { cache } from 'react'
import { eq } from 'drizzle-orm'
import { db, pool } from '@/lib/db'
import { wallets } from '@/lib/db/schema'
import { centsFromDb } from '@/lib/fintech/money'

export type WalletView = {
  availableCents: number
  escrowLockedCents: number
  cloutbucksCents: number
  /** CloutBucks currently locked in active match tickets, from the wallet_summary view. */
  escrowCloutbucks: number
}

async function escrowCloutbucksFor(userId: string) {
  try {
    const { rows } = await pool.query<{ escrow: string }>(
      'select escrow_wallet_balance::text as escrow from wallet_summary where user_id = $1',
      [userId],
    )
    return Number(rows[0]?.escrow ?? 0) || 0
  } catch {
    return 0
  }
}

/**
 * Read-only wallet snapshot for the header and home grid. It never creates a wallet, and it returns
 * null when the row (or the arena tables) don't exist yet so the UI can render without a database.
 */
export const getWalletView = cache(async (userId: string): Promise<WalletView | null> => {
  try {
    const [row] = await db
      .select({
        available: wallets.availableBalance,
        escrow: wallets.escrowLockedBalance,
        cloutbucks: wallets.cloutbucksBalance,
      })
      .from(wallets)
      .where(eq(wallets.userId, userId))
      .limit(1)
    if (!row) return null
    return {
      availableCents: centsFromDb(row.available),
      escrowLockedCents: centsFromDb(row.escrow),
      cloutbucksCents: centsFromDb(row.cloutbucks),
      escrowCloutbucks: await escrowCloutbucksFor(userId),
    }
  } catch {
    return null
  }
})
