import 'server-only'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { FieldValue, isStoreConfigured, store } from '@/lib/db/doc-store'
import { wallets } from '@/lib/db/schema'
import { isUniqueViolation, type Db } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { adjustWallet, ledgerKeyExists, postJournal } from '@/lib/fintech/ledger'
import { centsFromDb } from '@/lib/fintech/money'
import { CLOUTBUCK_UNITS, MAX_POINTS_PER_CONVERSION, POINTS_TO_CLOUTBUCKS } from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'
import { lockWallet } from '@/lib/fintech/wallet'
import { getPointTotals, pointEventDoc, pointsDoc } from '@/lib/points'

/**
 * Spending points for CloutBucks touches two stores: points live in the document store and the wallet in
 * the ledger. They cannot share one transaction, so the conversion is two idempotent steps keyed by a
 * client request id:
 *   1. debit the points and record a `debited` conversion (one transaction, rejects an overdraw);
 *   2. credit the wallet under a unique ledger key, then mark the conversion `credited`.
 * Retrying a request id, or starting any new conversion, finishes a step that was interrupted, so points are
 * never lost and never paid out twice.
 */

type Conversion = { requestId: string; sr: number; br: number; minted: number; status: 'debited' | 'credited' }

const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/

const conversionDoc = (userId: string, requestId: string) => pointsDoc(userId).collection('conversions').doc(requestId)

function parsePoints(value: unknown, label: string): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (n === undefined || n === null || n === '') return 0
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) {
    throw new FintechError(400, `${label} points must be a whole number.`, 'invalid_amount')
  }
  return n
}

function toConversion(requestId: string, data: Record<string, unknown>): Conversion {
  return {
    requestId,
    sr: Number(data.sr ?? 0),
    br: Number(data.br ?? 0),
    minted: Number(data.minted ?? 0),
    status: data.status === 'credited' ? 'credited' : 'debited',
  }
}

async function debitPoints(userId: string, requestId: string, sr: number, br: number): Promise<Conversion> {
  const ref = conversionDoc(userId, requestId)
  return store().runTransaction(async (tx) => {
    const existing = await tx.get(ref)
    if (existing.exists) return toConversion(requestId, existing.data() ?? {})

    const totals = (await tx.get(pointsDoc(userId))).data()
    if (sr > Number(totals?.srPoints ?? 0) || br > Number(totals?.brPoints ?? 0)) {
      throw new FintechError(409, 'You do not have that many points to convert.', 'insufficient_points')
    }

    const conversion: Conversion = { requestId, sr, br, minted: (sr + br) * POINTS_TO_CLOUTBUCKS * CLOUTBUCK_UNITS, status: 'debited' }
    const now = new Date()
    tx.create(ref, { sr, br, minted: conversion.minted, status: 'debited', createdAt: now })
    tx.set(pointsDoc(userId), { srPoints: FieldValue.increment(-sr), brPoints: FieldValue.increment(-br), updatedAt: now }, { merge: true })
    if (sr > 0) tx.create(pointEventDoc(userId, `convert_${requestId}_sr`), { type: 'sr', points: -sr, label: 'Converted to CloutBucks', createdAt: now })
    if (br > 0) tx.create(pointEventDoc(userId, `convert_${requestId}_br`), { type: 'br', points: -br, label: 'Converted to CloutBucks', createdAt: now })
    return conversion
  })
}

async function creditWallet(user: ArenaUser, conversion: Conversion, database: Db): Promise<void> {
  const key = `points_convert:${user.id}:${conversion.requestId}`
  const { wallet: row } = await ensureProfile(user, database)
  try {
    await database.transaction(async (tx) => {
      const wallet = await lockWallet(tx, row.userId)
      if (await ledgerKeyExists(tx, key)) return
      const balances = await adjustWallet(tx, wallet.id, { cloutbucks: conversion.minted })
      await postJournal(tx, {
        type: 'cloutbucks_convert',
        idempotencyKey: key,
        metadata: { source: 'points', sr: conversion.sr, br: conversion.br, rate: POINTS_TO_CLOUTBUCKS },
        legs: [
          { walletId: wallet.id, account: 'cloutbucks', cents: conversion.minted, balanceAfterCents: balances.cloutbucks },
          { walletId: null, account: 'external', cents: -conversion.minted },
        ],
      })
    })
  } catch (error) {
    // A concurrent retry won the unique idempotency key: the wallet is already credited.
    if (!isUniqueViolation(error)) throw error
  }
  await conversionDoc(user.id, conversion.requestId).update({ status: 'credited', creditedAt: new Date() })
}

async function finishInterrupted(user: ArenaUser, database: Db): Promise<void> {
  const pending = await pointsDoc(user.id).collection('conversions').where('status', '==', 'debited').limit(5).get()
  for (const doc of pending.docs) await creditWallet(user, toConversion(doc.id, doc.data()), database)
}

export type PointsConversionResult = {
  /** Whole CloutBucks received for this conversion. */
  cloutbucksReceived: number
  cloutbucksBalanceUnits: number
  srPoints: number
  brPoints: number
}

export async function convertPointsToCloutbucks(
  user: ArenaUser,
  input: { sr: unknown; br: unknown; requestId: unknown },
  database: Db = db,
): Promise<PointsConversionResult> {
  if (!isStoreConfigured()) throw new FintechError(503, 'Points are unavailable right now.', 'unavailable')
  if (typeof input.requestId !== 'string' || !REQUEST_ID.test(input.requestId)) {
    throw new FintechError(400, 'Invalid request id.', 'invalid_input')
  }
  const sr = parsePoints(input.sr, 'SR')
  const br = parsePoints(input.br, 'BR')
  if (sr + br <= 0) throw new FintechError(400, 'Choose how many points to convert.', 'invalid_amount')
  if (sr + br > MAX_POINTS_PER_CONVERSION) {
    throw new FintechError(400, `You can convert up to ${MAX_POINTS_PER_CONVERSION.toLocaleString('en-US')} points at a time.`, 'invalid_amount')
  }

  await finishInterrupted(user, database)
  const conversion = await debitPoints(user.id, input.requestId, sr, br)
  if (conversion.status === 'debited') await creditWallet(user, conversion, database)

  const [wallet] = await database.select({ cloutbucks: wallets.cloutbucksBalance }).from(wallets).where(eq(wallets.userId, user.id)).limit(1)
  const totals = await getPointTotals(user.id)
  return {
    cloutbucksReceived: conversion.minted / CLOUTBUCK_UNITS,
    cloutbucksBalanceUnits: wallet ? centsFromDb(wallet.cloutbucks) : 0,
    srPoints: totals.srPoints,
    brPoints: totals.brPoints,
  }
}

export const formatCloutbucks = (units: number) =>
  (units / CLOUTBUCK_UNITS).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
