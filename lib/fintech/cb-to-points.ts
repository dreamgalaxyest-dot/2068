import 'server-only'
import { eq } from 'drizzle-orm'
import { wallets } from '@/lib/db/schema'
import { db } from '@/lib/db'
import { FieldValue, store } from '@/lib/db/doc-store'
import { isUniqueViolation, type Db, type Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { adjustWallet, ledgerKeyExists, postJournal } from '@/lib/fintech/ledger'
import { cbForPoints, pointsForCb, CB_PER_POINT } from '@/lib/fintech/conversion-rates'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'
import { lockWallet } from '@/lib/fintech/wallet'
import { centsFromDb } from '@/lib/fintech/money'
import { CLOUTBUCK_UNITS } from '@/lib/fintech/policy'
import { pointsDoc, pointEventDoc, getPointTotals } from '@/lib/points'

/**
 * CloutBucks -> SR+BR. Converts at half the points-to-CB rate: every CB_PER_POINT CB becomes one point.
 * All converted points are credited as SR.
 *
 * Two steps, both keyed by the client's request id so a retry never pays twice:
 *   1. debit the wallet and post the ledger entry (one database transaction);
 *   2. credit the points in the document store under the same request id.
 * If step 2 is interrupted, the next request with the same id finishes the credit from the stored
 * debit instead of charging the wallet again.
 */

const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/
const GRANT_CAP = 100_000

export type CbToPointsResult = {
  cbSpent: number
  srGranted: number
  brGranted: number
  cloutbucksBalance: number
  srPoints: number
  brPoints: number
}

export function parseRequestId(value: unknown): string {
  if (typeof value !== 'string' || !REQUEST_ID.test(value)) throw new FintechError(400, 'Invalid request id.', 'invalid_input')
  return value
}

function parseCb(value: unknown): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n <= 0) {
    throw new FintechError(400, 'Enter a whole number of CloutBucks to convert.', 'invalid_amount')
  }
  if (n > GRANT_CAP * CB_PER_POINT) throw new FintechError(400, 'That conversion is too large.', 'invalid_amount')
  return n
}

export async function convertCbToPoints(user: ArenaUser, input: { cb: unknown; requestId: unknown }, database: Db = db): Promise<CbToPointsResult> {
  const requestId = parseRequestId(input.requestId)
  const cb = parseCb(input.cb)
  const points = pointsForCb(cb)
  if (points <= 0) throw new FintechError(400, `Convert at least ${CB_PER_POINT} CB to receive one point.`, 'invalid_amount')
  const spend = cbForPoints(points)

  await ensureProfile(user, database)
  // The amount is part of the key, so reusing a request id with a different amount is a new operation
  // and can never credit points that do not match what was debited.
  const ledgerKey = `cb_to_points:${user.id}:${requestId}:${spend}`

  await database.transaction(async (tx: Tx) => {
    const wallet = await lockWallet(tx, user.id)
    if (await ledgerKeyExists(tx, ledgerKey)) return
    if (centsFromDb(wallet.cloutbucksBalance) < spend * CLOUTBUCK_UNITS) {
      throw new FintechError(402, 'Not enough available CloutBucks for that conversion.', 'insufficient_cloutbucks')
    }
    const balances = await adjustWallet(tx, wallet.id, { cloutbucks: -spend * CLOUTBUCK_UNITS })
    await postJournal(tx, {
      type: 'cloutbucks_convert',
      idempotencyKey: ledgerKey,
      metadata: { source: 'cb_to_points', cb: spend, points },
      legs: [
        { walletId: wallet.id, account: 'cloutbucks', cents: -spend * CLOUTBUCK_UNITS, balanceAfterCents: balances.cloutbucks },
        { walletId: null, account: 'external', cents: spend * CLOUTBUCK_UNITS },
      ],
    })
  }).catch((error) => {
    if (!isUniqueViolation(error)) throw error
  })

  // Credit the points once. The grant is recorded under the request id, so a retry finds it and does not repeat.
  const grantRef = pointEventDoc(user.id, `cbtopts_${requestId}_${spend}`)
  await store().runTransaction(async (ptx) => {
    const existing = await ptx.get(grantRef)
    if (existing.exists) return
    ptx.create(grantRef, { type: 'sr', points, label: 'Converted from CloutBucks', createdAt: new Date() })
    ptx.set(pointsDoc(user.id), { srPoints: FieldValue.increment(points), updatedAt: new Date() }, { merge: true })
  })

  const totals = await getPointTotals(user.id)
  const [wallet] = await database.select({ cb: wallets.cloutbucksBalance }).from(wallets).where(eq(wallets.userId, user.id)).limit(1)
  return {
    cbSpent: spend,
    srGranted: points,
    brGranted: 0,
    cloutbucksBalance: wallet ? centsFromDb(wallet.cb) / CLOUTBUCK_UNITS : 0,
    srPoints: totals.srPoints,
    brPoints: totals.brPoints,
  }
}
