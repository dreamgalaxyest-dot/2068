import 'server-only'
import { cache } from 'react'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { wallets } from '@/lib/db/schema'
import { centsFromDb } from '@/lib/fintech/money'

export type WalletView = { availableCents: number; escrowLockedCents: number; cloutbucksCents: number }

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
    }
  } catch {
    return null
  }
})
