import { eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { ensureProfile } from '@/lib/fintech/profiles'
import { FintechError } from '@/lib/fintech/errors'
import { requireArenaUser, respond, readJson } from '@/lib/fintech/http'
import { CLOUTBUCK_UNITS, rankTierFor } from '@/lib/fintech/policy'
import { convertPointsToCloutbucks } from '@/lib/fintech/points-convert'
import { convertCbToPoints } from '@/lib/fintech/cb-to-points'
import { lockWallet } from '@/lib/fintech/wallet'
import { adjustWallet, postJournal } from '@/lib/fintech/ledger'
import { centsFromDb } from '@/lib/fintech/money'
import { userProfiles, wallets } from '@/lib/db/schema'
import { getPointTotals } from '@/lib/points'
import { pool } from '@/lib/db'
import { parseWagerCb } from '@/lib/social/wagers'
import { isRateLimited } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

/** Balances, points and the official tier for the signed-in user. */
export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    const { profile, wallet } = await ensureProfile(user)
    const points = await getPointTotals(user.id)
    // CloutBucks locked in open tickets (wager escrow), from the same wallet_summary view the header uses.
    const escrow = await pool.query<{ escrow: string }>(
      'select escrow_wallet_balance::text as escrow from wallet_summary where user_id = $1',
      [user.id],
    ).then((r) => Number(r.rows[0]?.escrow ?? 0)).catch(() => 0);
    return {
      profile: {
        id: user.id,
        gamertag: profile.username,
        sr_points: points.srPoints,
        br_points: points.brPoints,
        tier: rankTierFor(points.srPoints, points.brPoints),
      },
      wallet: {
        cloutbucks_balance: centsFromDb(wallet.cloutbucksBalance) / CLOUTBUCK_UNITS,
        escrow_wager_balance: escrow,
      },
    }
  })
}

/**
 * Peer-to-peer CloutBucks gift. The sender is always the signed-in user. The recipient is looked up by
 * gamertag. Both wallet rows are locked in id order, then the debit, credit and two ledger rows post in one
 * transaction, so a gift is never half-applied.
 */
async function gift(sender: { id: string; name: string; email: string; admin: boolean }, body: Record<string, unknown>) {
  const requestId = typeof body.requestId === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(body.requestId) ? body.requestId : ''
  if (!requestId) throw new FintechError(400, 'Missing gift request id.', 'invalid_input')
  const tag = typeof body.recipientGamertag === 'string' ? body.recipientGamertag.trim() : ''
  if (!tag) throw new FintechError(400, 'Enter the recipient gamertag.', 'invalid_input')
  const amount = parseWagerCb(body.amountCb)
  if (amount <= 0) throw new FintechError(400, 'Gift amount must be at least 1 CB.', 'invalid_amount')
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 140) : ''

  await ensureProfile(sender)
  return db.transaction(async (tx) => {
    const [recipient] = await tx
      .select({ userId: userProfiles.userId })
      .from(userProfiles)
      .where(sql`lower(${userProfiles.username}) = lower(${tag})`)
      .limit(1)
    if (!recipient) throw new FintechError(404, 'No player with that gamertag.', 'recipient_not_found')
    if (recipient.userId === sender.id) throw new FintechError(400, 'You cannot gift CloutBucks to yourself.', 'invalid_input')

    // Lock in user id order so two players gifting each other at once cannot deadlock.
    const [firstId, secondId] = sender.id < recipient.userId ? [sender.id, recipient.userId] : [recipient.userId, sender.id]
    const firstWallet = await lockWallet(tx, firstId)
    const secondWallet = await lockWallet(tx, secondId)
    const senderWallet = firstId === sender.id ? firstWallet : secondWallet
    const recipientWallet = firstId === sender.id ? secondWallet : firstWallet
    const balance = centsFromDb(senderWallet.cloutbucksBalance)
    if (balance < amount * CLOUTBUCK_UNITS) {
      throw new FintechError(402, 'Not enough available CloutBucks to send that gift.', 'insufficient_cloutbucks')
    }

    const debit = await adjustWallet(tx, senderWallet.id, { cloutbucks: -amount * CLOUTBUCK_UNITS })
    const credit = await adjustWallet(tx, recipientWallet.id, { cloutbucks: amount * CLOUTBUCK_UNITS })
    await postJournal(tx, {
      type: 'cloutbucks_convert',
      idempotencyKey: `gift:${requestId}`,
      metadata: { source: 'gift', to: recipient.userId, note },
      legs: [
        { walletId: senderWallet.id, account: 'cloutbucks', cents: -amount * CLOUTBUCK_UNITS, balanceAfterCents: debit.cloutbucks },
        { walletId: recipientWallet.id, account: 'cloutbucks', cents: amount * CLOUTBUCK_UNITS, balanceAfterCents: credit.cloutbucks },
      ],
    })

    const [after] = await tx.select({ cb: wallets.cloutbucksBalance }).from(wallets).where(eq(wallets.id, senderWallet.id)).limit(1)
    return { ok: true, sent: amount, recipient: tag, cloutbucks_balance: centsFromDb(after.cb) / CLOUTBUCK_UNITS }
  })
}

/**
 * Two-way SR+BR <-> CloutBucks converter. Points -> CB runs through convertPointsToCloutbucks, which
 * debits the points and credits the wallet idempotently. CB -> points is not built yet, so it returns a
 * clear error rather than inventing a rate.
 */
async function convert(user: { id: string; name: string; email: string; admin: boolean }, body: Record<string, unknown>) {
  const direction = body.direction
  if (direction === 'cb_to_points') {
    const result = await convertCbToPoints(user, { cb: body.amount, requestId: body.requestId })
    return {
      ok: true,
      cloutbucks_balance: result.cloutbucksBalance,
      cloutbucks_spent: result.cbSpent,
      sr_points: result.srPoints,
      br_points: result.brPoints,
      tier: rankTierFor(result.srPoints, result.brPoints),
    }
  }
  if (direction !== 'points_to_cb') throw new FintechError(400, 'Choose a conversion direction.', 'invalid_input')
  // The hub sends one amount. It is spent from SR first, then BR, so the player never overdraws either pool.
  const requested = Math.floor(Number(body.amount ?? 0))
  const totals = await getPointTotals(user.id)
  const explicitSr = body.sr !== undefined ? Math.floor(Number(body.sr)) : null
  const explicitBr = body.br !== undefined ? Math.floor(Number(body.br)) : null
  const sr = explicitSr ?? Math.min(requested, Math.floor(totals.srPoints))
  const br = explicitBr ?? Math.max(0, Math.min(requested - sr, Math.floor(totals.brPoints)))
  const requestId = typeof body.requestId === 'string' && body.requestId.length >= 16 ? body.requestId : `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
  const result = await convertPointsToCloutbucks(user, { sr, br, requestId })
  return {
    ok: true,
    cloutbucks_balance: result.cloutbucksBalanceUnits / CLOUTBUCK_UNITS,
    cloutbucks_received: result.cloutbucksReceived,
    sr_points: result.srPoints,
    br_points: result.brPoints,
    tier: rankTierFor(result.srPoints, result.brPoints),
  }
}

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    if (await isRateLimited(`wallet-${user.id}`, 30, 60_000)) {
      throw new FintechError(429, 'Too many wallet requests. Wait a minute and try again.', 'rate_limited')
    }
    if (body.action === 'gift') return gift(user, body)
    if (body.action === 'convert') return convert(user, body)
    throw new FintechError(400, 'Unsupported action.', 'invalid_input')
  })
}
