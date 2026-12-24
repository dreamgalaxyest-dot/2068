import 'server-only'
import { and, desc, eq, sql } from 'drizzle-orm'
import { logAudit } from '@/lib/audit'
import { db } from '@/lib/db'
import { ledgerTransactions, user as userTable, wallets } from '@/lib/db/schema'
import { isUniqueViolation, type Db } from '@/lib/fintech/db'
import { adjustWallet, ledgerKeyExists, postJournal } from '@/lib/fintech/ledger'
import { centsFromDb } from '@/lib/fintech/money'
import { CLOUTBUCK_UNITS } from '@/lib/fintech/policy'
import { ensureProfile } from '@/lib/fintech/profiles'
import { lockWallet } from '@/lib/fintech/wallet'
import { requireStaffRole } from '@/lib/roles'
import { HttpError, type SessionUser } from '@/lib/session'

/** Largest single grant, in whole CloutBucks. */
export const MAX_ADMIN_GRANT_CLOUTBUCKS = 100_000

const REQUEST_ID = /^[A-Za-z0-9-]{16,64}$/
const AMOUNT = /^\d{1,6}(\.\d{1,2})?$/

export type GrantHistoryRow = {
  id: string
  recipientName: string | null
  recipientEmail: string | null
  cloutbucks: number
  grantedByEmail: string | null
  note: string | null
  createdAt: Date
}

/** Most recent admin grants, newest first. Read straight from the ledger so it always matches wallet balances. */
export async function listGrantHistory(actor: SessionUser, limit = 50, database: Db = db): Promise<GrantHistoryRow[]> {
  await requireStaffRole(actor, 'super')
  const rows = await database
    .select({
      groupId: ledgerTransactions.groupId,
      amount: ledgerTransactions.amount,
      metadata: ledgerTransactions.metadata,
      createdAt: ledgerTransactions.createdAt,
      name: userTable.name,
      email: userTable.email,
    })
    .from(ledgerTransactions)
    .leftJoin(wallets, eq(wallets.id, ledgerTransactions.walletId))
    .leftJoin(userTable, eq(userTable.id, wallets.userId))
    .where(
      and(
        eq(ledgerTransactions.account, 'cloutbucks'),
        eq(ledgerTransactions.transactionType, 'cloutbucks_convert'),
        sql`${ledgerTransactions.metadata}->>'source' = 'admin_grant'`,
      ),
    )
    .orderBy(desc(ledgerTransactions.createdAt))
    .limit(Math.min(Math.max(limit, 1), 200))

  return rows.map((r) => {
    const meta = r.metadata ?? {}
    return {
      id: r.groupId,
      recipientName: r.name,
      recipientEmail: r.email,
      cloutbucks: centsFromDb(r.amount) / CLOUTBUCK_UNITS,
      grantedByEmail: typeof meta.grantedByEmail === 'string' ? meta.grantedByEmail : null,
      note: typeof meta.note === 'string' && meta.note ? meta.note : null,
      createdAt: r.createdAt,
    }
  })
}

export type GrantResult = { name: string; email: string; units: number; balanceUnits: number; alreadyApplied: boolean }

/**
 * Super admins credit CloutBucks straight to a wallet. The grant posts a balanced journal entry against the
 * external account under a unique key built from the client request id, so a double click or a retry
 * credits the wallet once.
 */
export async function grantCloutbucks(
  actor: SessionUser,
  input: { email: unknown; amount: unknown; requestId: unknown; note: unknown },
  database: Db = db,
): Promise<GrantResult> {
  await requireStaffRole(actor, 'super')

  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  if (!email || email.length > 254) throw new HttpError(400, 'Enter the account email.')
  const amountText = typeof input.amount === 'string' ? input.amount.trim() : ''
  if (!AMOUNT.test(amountText)) throw new HttpError(400, 'Enter an amount with at most two decimals.')
  const units = Math.round(Number(amountText) * CLOUTBUCK_UNITS)
  if (units <= 0) throw new HttpError(400, 'The amount must be greater than zero.')
  if (units > MAX_ADMIN_GRANT_CLOUTBUCKS * CLOUTBUCK_UNITS) {
    throw new HttpError(400, `You can give up to ${MAX_ADMIN_GRANT_CLOUTBUCKS.toLocaleString('en-US')} CloutBucks at a time.`)
  }
  if (typeof input.requestId !== 'string' || !REQUEST_ID.test(input.requestId)) throw new HttpError(400, 'Invalid request id.')
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 140) : ''

  const [target] = await database.select().from(userTable).where(eq(userTable.email, email)).limit(1)
  if (!target) throw new HttpError(404, 'No account uses that email. They need to sign up first.')

  const key = `admin_grant:${actor.id}:${input.requestId}`
  const { wallet: row } = await ensureProfile({ id: target.id, name: target.name, email: target.email }, database)

  let alreadyApplied = false
  let balanceUnits = 0
  try {
    balanceUnits = await database.transaction(async (tx) => {
      const wallet = await lockWallet(tx, row.userId)
      if (await ledgerKeyExists(tx, key)) {
        alreadyApplied = true
        return centsFromDb(wallet.cloutbucksBalance)
      }
      const balances = await adjustWallet(tx, wallet.id, { cloutbucks: units })
      await postJournal(tx, {
        type: 'cloutbucks_convert',
        idempotencyKey: key,
        metadata: { source: 'admin_grant', grantedBy: actor.id, grantedByEmail: actor.email, note: note || null },
        legs: [
          { walletId: wallet.id, account: 'cloutbucks', cents: units, balanceAfterCents: balances.cloutbucks },
          { walletId: null, account: 'external', cents: -units },
        ],
      })
      return balances.cloutbucks
    })
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    alreadyApplied = true
  }

  if (!alreadyApplied) {
    await logAudit(actor, 'cloutbucks.grant', { target: target.email, cloutbucks: units / CLOUTBUCK_UNITS, note: note || undefined })
  }
  return { name: target.name, email: target.email, units, balanceUnits, alreadyApplied }
}
