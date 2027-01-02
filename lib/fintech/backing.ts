import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { dailyBackingLog, arenaMatchBackers, arenaMatches, arenaMatchParticipants, userProfiles } from '@/lib/db/schema'
import { isUniqueViolation, type Db } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { adjustWallet, ledgerKeyExists, postJournal } from '@/lib/fintech/ledger'
import { centsFromDb, dbMoney, formatCents, parsePositiveCents } from '@/lib/fintech/money'
import { MAX_TAP_CENTS } from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'
import { assertFloor, lockWallet } from '@/lib/fintech/wallet'

export type BackInput = {
  matchId: string
  amount: unknown
  /** Competitor being backed. Optional only when the match has a single participant. */
  backedUserId?: string
  /** Client-supplied key so a double tap or retried request is applied once. */
  idempotencyKey?: string
}

/**
 * #CloutBook backing: moves funds from the backer's available balance into escrow for one match.
 * Everything happens in one transaction, with the match row locked first and the wallet second (the same
 * order settlement uses), so concurrent taps cannot overshoot the 100-backer cap or overdraw a wallet.
 */
export async function backMatch(user: ArenaUser, input: BackInput, database: Db = db) {
  const cents = parsePositiveCents(input.amount, MAX_TAP_CENTS)
  await ensureProfile(user, database)
  const key = input.idempotencyKey ? `back:${user.id}:${input.idempotencyKey}` : undefined
  if (input.idempotencyKey && !/^[A-Za-z0-9_-]{8,64}$/.test(input.idempotencyKey)) {
    throw new FintechError(400, 'Invalid idempotency key.', 'invalid_input')
  }

  try {
    return await database.transaction(async (tx) => {
      const [match] = await tx.select().from(arenaMatches).where(eq(arenaMatches.id, input.matchId)).for('update').limit(1)
      if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
      if (match.status !== 'open' && match.status !== 'live') {
        throw new FintechError(409, 'Backing is closed for this match.', 'match_closed')
      }

      // Re-read the profile inside the transaction so KYC and tier are current.
      const [current] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, user.id)).limit(1)
      if (!current || current.kycStatus !== 'verified') {
        throw new FintechError(403, 'Verify your identity before backing a match.', 'kyc_required')
      }

      const participants = await tx
        .select({ userId: arenaMatchParticipants.userId })
        .from(arenaMatchParticipants)
        .where(eq(arenaMatchParticipants.matchId, match.id))
      if (participants.some((p) => p.userId === user.id)) {
        throw new FintechError(403, 'Competitors cannot back their own match.', 'self_backing')
      }
      const backedUserId = input.backedUserId ?? (participants.length === 1 ? participants[0].userId : undefined)
      if (!backedUserId || !participants.some((p) => p.userId === backedUserId)) {
        throw new FintechError(400, 'Choose a competitor in this match to back.', 'invalid_target')
      }

      const [target] = await tx.select({ tier: userProfiles.rankTier }).from(userProfiles).where(eq(userProfiles.userId, backedUserId)).limit(1)
      const targetTier = target?.tier ?? 'Beggar'
      // The host sets the custom Min/Max backing limits for this match. Both can start at $0.
      const minimum = Math.max(0, match.minBackingCents ?? 0)
      const maximum = match.maxBackingCents ?? MAX_TAP_CENTS
      if (cents < minimum) {
        throw new FintechError(400, `Minimum backing for this match is ${formatCents(minimum)}.`, 'below_match_minimum')
      }
      if (cents > maximum) {
        throw new FintechError(400, `Maximum backing for this match is ${formatCents(maximum)}.`, 'above_match_maximum')
      }

      const wallet = await lockWallet(tx, user.id)
      if (key && (await ledgerKeyExists(tx, key))) return { duplicate: true as const }
      assertFloor(centsFromDb(wallet.availableBalance), cents)

      const [existing] = await tx
        .select()
        .from(arenaMatchBackers)
        .where(and(eq(arenaMatchBackers.matchId, match.id), eq(arenaMatchBackers.backerId, user.id)))
        .limit(1)

      if (existing) {
        if (existing.backedUserId !== backedUserId) {
          throw new FintechError(409, 'You already backed the other side of this match.', 'side_locked')
        }
        await tx
          .update(arenaMatchBackers)
          .set({ amount: sql`${arenaMatchBackers.amount} + ${dbMoney(cents)}::numeric`, taps: sql`${arenaMatchBackers.taps} + 1`, updatedAt: new Date() })
          .where(eq(arenaMatchBackers.id, existing.id))
      } else {
        if (match.backerCount >= match.maxBackers) {
          throw new FintechError(409, 'This match already has its maximum of 100 backers.', 'match_full')
        }
        await tx.insert(arenaMatchBackers).values({ matchId: match.id, backerId: user.id, backedUserId, amount: dbMoney(cents) })
      }

      await tx
        .update(arenaMatches)
        .set({
          escrowTotal: sql`${arenaMatches.escrowTotal} + ${dbMoney(cents)}::numeric`,
          backerCount: existing ? match.backerCount : match.backerCount + 1,
        })
        .where(eq(arenaMatches.id, match.id))

      const balances = await adjustWallet(tx, wallet.id, { available: -cents, escrow: cents })
      await tx.insert(dailyBackingLog).values({ backerId: user.id, backedUserId, targetTier, cents })
      await postJournal(tx, {
        type: 'backing_lock',
        matchId: match.id,
        idempotencyKey: key,
        metadata: { backedUserId },
        legs: [
          { walletId: wallet.id, account: 'available', cents: -cents, balanceAfterCents: balances.available },
          { walletId: wallet.id, account: 'escrow', cents, balanceAfterCents: balances.escrow },
        ],
      })

      return {
        duplicate: false as const,
        matchId: match.id,
        backedUserId,
        lockedCents: cents,
        availableCents: balances.available,
        escrowLockedCents: balances.escrow,
        backerCount: existing ? match.backerCount : match.backerCount + 1,
      }
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new FintechError(409, 'That backing request was already applied.', 'duplicate_request')
    }
    throw error
  }
}
