import { and, asc, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  arenaMatchBackers,
  arenaMatches,
  arenaMatchParticipants,
  liveStreams,
  matchChatMessages,
  notifications,
  userProfiles,
  wallets,
  type ArenaMatchStatus,
} from '@/lib/db/schema'
import { glicko2Update } from '@/lib/arena/glicko2'
import type { Db, Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { adjustWallet, ledgerKeyExists, postJournal, type Leg } from '@/lib/fintech/ledger'
import { centsFromDb, dbMoney, formatCents } from '@/lib/fintech/money'
import { BASE_SR_POINTS, BR_PER_DOLLAR, SPLITS, SR_MULTIPLIER, rankTierFor } from '@/lib/fintech/policy'
import { hasLockedTicket, refundTicket, settleTicket } from '@/lib/social/wagers'

type Side = 'A' | 'B'
type MatchRow = typeof arenaMatches.$inferSelect

const CLAIMABLE: ArenaMatchStatus[] = ['open', 'live', 'verifying']
const SETTLEABLE: ArenaMatchStatus[] = ['open', 'live', 'verifying', 'disputed']
const MAX_GLICKO_SWING = 60

export function parseSide(value: unknown): Side {
  if (value !== 'A' && value !== 'B') throw new FintechError(400, 'winnerSide must be "A" or "B".', 'invalid_input')
  return value
}

/** Proof must be an https URL or a path on our own origin. */
export function parseProofUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.length > 500) throw new FintechError(400, 'Invalid proof URL.', 'invalid_input')
  // Browsers treat "\" like "/", so "/\evil.com" would resolve off-site. Control characters are never valid either.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) throw new FintechError(400, 'Invalid proof URL.', 'invalid_input')
  if (value.startsWith('/') && !value.startsWith('//')) return value
  try {
    if (new URL(value).protocol === 'https:') return value
  } catch {
    // falls through to the error below
  }
  throw new FintechError(400, 'Proof must be an https image URL.', 'invalid_input')
}

/**
 * Splits a purse between the winning competitors. The platform cut is rounded in the platform's favour
 * never; the cut is `pool - net`, so every cent is accounted for. Remainder cents go to the first recipient.
 */
export function distributePurse(poolCents: number, platformBps: number, recipients: number) {
  const net = Math.floor((poolCents * (10_000 - platformBps)) / 10_000)
  const fee = poolCents - net
  const base = Math.floor(net / recipients)
  const shares = Array.from({ length: recipients }, (_, i) => (i === 0 ? base + (net - base * recipients) : base))
  return { net, fee, shares }
}

async function recordMessage(tx: Tx, matchId: string, body: string, userId: string | null, kind: 'system' | 'screenshot_proof', attachmentUrl?: string | null) {
  await tx.insert(matchChatMessages).values({ matchId, userId, kind, body, attachmentUrl: attachmentUrl ?? null })
}

/** Applies the outcome of a locked match: pays the purse, books the platform cut, updates ratings and tiers. */
async function settleLocked(tx: Tx, match: MatchRow, outcome: { winnerSide: Side; proofUrl: string | null; settledBy: string }) {
  if (!SETTLEABLE.includes(match.status)) throw new FintechError(409, 'This match can no longer be settled.', 'match_closed')

  const participants = await tx.select().from(arenaMatchParticipants).where(eq(arenaMatchParticipants.matchId, match.id))
  const winners = participants
    .filter((p) => p.side === outcome.winnerSide)
    .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain) || a.userId.localeCompare(b.userId))
  const losers = participants.filter((p) => p.side !== outcome.winnerSide)
  if (winners.length === 0) throw new FintechError(409, 'The winning side has no competitors.', 'invalid_outcome')
  if (match.mode !== 'solo' && losers.length === 0) throw new FintechError(409, 'The match is still waiting for an opponent.', 'invalid_outcome')

  const backers = await tx.select().from(arenaMatchBackers).where(eq(arenaMatchBackers.matchId, match.id))
  const poolCents = backers.reduce((sum, b) => sum + centsFromDb(b.amount), 0)
  if (poolCents !== centsFromDb(match.escrowTotal)) {
    throw new FintechError(500, 'Escrow total does not match the backings.', 'escrow_mismatch')
  }
  const split = SPLITS[match.splitKind]
  const { net, fee, shares } = distributePurse(poolCents, split.platformBps, winners.length)

  if (poolCents > 0) {
    const key = `settle:${match.id}`
    if (await ledgerKeyExists(tx, key)) throw new FintechError(409, 'This match was already settled.', 'already_settled')

    await tx
      .insert(wallets)
      .values(winners.map((w) => ({ userId: w.userId })))
      .onConflictDoNothing()
    const walletRows = await tx
      .select()
      .from(wallets)
      .where(inArray(wallets.userId, [...new Set([...backers.map((b) => b.backerId), ...winners.map((w) => w.userId)])]))
      .orderBy(asc(wallets.userId))
      .for('update')
    const walletOf = new Map(walletRows.map((w) => [w.userId, w]))

    const legs: Leg[] = []
    for (const backer of backers) {
      const wallet = walletOf.get(backer.backerId)
      if (!wallet) throw new FintechError(500, 'Backer wallet missing.', 'wallet_missing')
      const cents = centsFromDb(backer.amount)
      const balances = await adjustWallet(tx, wallet.id, { escrow: -cents })
      legs.push({ walletId: wallet.id, account: 'escrow', cents: -cents, balanceAfterCents: balances.escrow })
    }
    for (const [index, winner] of winners.entries()) {
      const wallet = walletOf.get(winner.userId)
      if (!wallet) throw new FintechError(500, 'Winner wallet missing.', 'wallet_missing')
      const balances = await adjustWallet(tx, wallet.id, { available: shares[index] })
      legs.push({ walletId: wallet.id, account: 'available', cents: shares[index], balanceAfterCents: balances.available })
    }
    legs.push({ walletId: null, account: 'platform_revenue', cents: fee })

    await postJournal(tx, {
      type: split.ledgerType,
      matchId: match.id,
      idempotencyKey: key,
      metadata: { winnerSide: outcome.winnerSide, poolCents, netCents: net, feeCents: fee, settledBy: outcome.settledBy },
      legs,
    })
  }

  // A locked two-player ticket awards its own fixed SR (+100 win / +25 loss), so the rating formula must not also move SR.
  const ticketAwardsSr = match.mode !== 'solo' && (await hasLockedTicket(tx, match.id))
  await applyRatings(tx, match, participants, outcome.winnerSide, backers, ticketAwardsSr)

  await tx
    .update(arenaMatches)
    .set({
      status: 'settled',
      winnerId: winners[0].userId,
      winnerSide: outcome.winnerSide,
      verificationProofUrl: outcome.proofUrl ?? match.verificationProofUrl,
      platformFee: dbMoney(fee),
      winnerPayout: dbMoney(net),
      settledAt: new Date(),
    })
    .where(eq(arenaMatches.id, match.id))
  await settleTicket(tx, match.id, winners[0].userId)
  await tx
    .update(liveStreams)
    .set({ status: 'ended', endedAt: new Date() })
    .where(and(eq(liveStreams.matchId, match.id), inArray(liveStreams.status, ['idle', 'live'])))

  await tx.insert(notifications).values([
    ...winners.map((w, i) => ({
      userId: w.userId,
      type: 'payout' as const,
      title: 'You won',
      message: `Your match was settled. ${formatCents(shares[i])} was added to your wallet.`,
      link: `/matches/${match.id}`,
    })),
    ...losers.map((l) => ({
      userId: l.userId,
      type: 'match_status' as const,
      title: 'Match settled',
      message: 'Your match was settled. Better luck in the next one.',
      link: `/matches/${match.id}`,
    })),
  ])
  await recordMessage(tx, match.id, `Match settled: side ${outcome.winnerSide} wins.`, null, 'system')

  return { matchId: match.id, winnerSide: outcome.winnerSide, poolCents, payoutCents: net, platformFeeCents: fee, split: match.splitKind }
}

async function applyRatings(
  tx: Tx,
  match: MatchRow,
  participants: (typeof arenaMatchParticipants.$inferSelect)[],
  winnerSide: Side,
  backers: (typeof arenaMatchBackers.$inferSelect)[],
  ticketAwardsSr = false,
) {
  const profileRows = await tx
    .select()
    .from(userProfiles)
    .where(inArray(userProfiles.userId, [...new Set([...participants.map((p) => p.userId), ...backers.map((b) => b.backerId)])]))
    .orderBy(asc(userProfiles.userId))
    .for('update')
  const profileOf = new Map(profileRows.map((p) => [p.userId, p]))
  const multiplier = SR_MULTIPLIER[match.competitionKind]

  const sideAverage = (side: Side) => {
    const rows = participants.map((p) => (p.side === side ? profileOf.get(p.userId) : undefined)).filter((p) => p !== undefined)
    if (rows.length === 0) return null
    const count = rows.length
    return {
      rating: rows.reduce((s, p) => s + p.skillRating, 0) / count,
      rd: rows.reduce((s, p) => s + Number(p.skillRd), 0) / count,
      volatility: rows.reduce((s, p) => s + Number(p.skillVolatility), 0) / count,
    }
  }
  const sides = { A: sideAverage('A'), B: sideAverage('B') }

  const updates = new Map<string, { skillRating: number; skillRd: string; skillVolatility: string; backerRating: number }>()
  for (const p of participants) {
    const profile = profileOf.get(p.userId)
    if (!profile) continue
    const won = p.side === winnerSide
    const opponent = sides[p.side === 'A' ? 'B' : 'A']
    let skillRating = profile.skillRating
    let skillRd = Number(profile.skillRd)
    let skillVolatility = Number(profile.skillVolatility)
    if (ticketAwardsSr) {
      // SR is awarded by the locked ticket at settlement.
    } else if (match.mode === 'solo' || !opponent) {
      skillRating += won ? BASE_SR_POINTS * multiplier : 0
    } else {
      const next = glicko2Update(
        { rating: profile.skillRating, rd: skillRd, volatility: skillVolatility },
        opponent,
        won ? 1 : 0,
      )
      const swing = Math.max(-MAX_GLICKO_SWING, Math.min(MAX_GLICKO_SWING, next.rating - profile.skillRating))
      const delta = won ? Math.max(1, swing) : Math.min(-1, swing)
      skillRating += delta * multiplier
      skillRd = next.rd
      skillVolatility = next.volatility
    }
    updates.set(p.userId, {
      skillRating: Math.max(0, Math.round(skillRating)),
      skillRd: skillRd.toFixed(2),
      skillVolatility: skillVolatility.toFixed(6),
      backerRating: profile.backerRating,
    })
  }

  // Backers of the winning competitor earn Backer Rating per dollar locked: 1x as a competitor, 2x as a fan.
  const winningUsers = new Set(participants.filter((p) => p.side === winnerSide).map((p) => p.userId))
  for (const backer of backers) {
    if (!winningUsers.has(backer.backedUserId)) continue
    const profile = profileOf.get(backer.backerId)
    if (!profile) continue
    const earned = Math.floor(centsFromDb(backer.amount) / 100) * BR_PER_DOLLAR[profile.role]
    const current = updates.get(backer.backerId)
    updates.set(backer.backerId, {
      skillRating: current?.skillRating ?? profile.skillRating,
      skillRd: current?.skillRd ?? profile.skillRd,
      skillVolatility: current?.skillVolatility ?? profile.skillVolatility,
      backerRating: (current?.backerRating ?? profile.backerRating) + earned,
    })
  }

  for (const [userId, next] of updates) {
    await tx
      .update(userProfiles)
      .set({ ...next, rankTier: rankTierFor(next.skillRating, next.backerRating), updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId))
  }
}

/**
 * A competitor reports who won. Two agreeing reports (one from each side) settle the match automatically;
 * conflicting reports mark it disputed for staff. Solo runs always wait for staff or the verifier.
 */
export async function submitResult(
  userId: string,
  matchId: string,
  input: { winnerSide: unknown; proofUrl?: unknown },
  database: Db = db,
) {
  const winnerSide = parseSide(input.winnerSide)
  const proofUrl = parseProofUrl(input.proofUrl)
  return database.transaction(async (tx) => {
    const [match] = await tx.select().from(arenaMatches).where(eq(arenaMatches.id, matchId)).for('update').limit(1)
    if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
    if (match.status === 'settled') throw new FintechError(409, 'This match was already settled.', 'already_settled')
    if (!CLAIMABLE.includes(match.status)) throw new FintechError(409, 'Results can no longer be reported for this match.', 'match_closed')

    const [mine] = await tx
      .select()
      .from(arenaMatchParticipants)
      .where(and(eq(arenaMatchParticipants.matchId, matchId), eq(arenaMatchParticipants.userId, userId)))
      .limit(1)
    if (!mine) throw new FintechError(403, 'Only match participants can report a result.', 'not_participant')

    await tx
      .update(arenaMatchParticipants)
      .set({ claimedWinnerSide: winnerSide, claimProofUrl: proofUrl, claimedAt: new Date() })
      .where(and(eq(arenaMatchParticipants.matchId, matchId), eq(arenaMatchParticipants.userId, userId)))
    await recordMessage(tx, matchId, `Result report: side ${winnerSide} wins.`, userId, 'screenshot_proof', proofUrl)
    if (proofUrl) await tx.update(arenaMatches).set({ verificationProofUrl: proofUrl }).where(eq(arenaMatches.id, matchId))

    if (match.mode === 'solo') {
      await tx.update(arenaMatches).set({ status: 'verifying' }).where(eq(arenaMatches.id, matchId))
      return { status: 'verifying' as const, settled: false as const }
    }

    const claims = (await tx.select().from(arenaMatchParticipants).where(eq(arenaMatchParticipants.matchId, matchId))).filter(
      (p) => p.claimedWinnerSide,
    )
    const claimedSides = new Set(claims.map((p) => p.claimedWinnerSide))
    if (claimedSides.size > 1) {
      await tx.update(arenaMatches).set({ status: 'disputed' }).where(eq(arenaMatches.id, matchId))
      await recordMessage(tx, matchId, 'Reported results conflict. Staff will review the proof.', null, 'system')
      return { status: 'disputed' as const, settled: false as const }
    }
    const hasBothSides = new Set(claims.map((p) => p.side)).size === 2
    if (!hasBothSides) {
      await tx.update(arenaMatches).set({ status: 'verifying' }).where(eq(arenaMatches.id, matchId))
      return { status: 'verifying' as const, settled: false as const }
    }

    const result = await settleLocked(tx, match, { winnerSide, proofUrl, settledBy: 'dual_confirmation' })
    return { status: 'settled' as const, settled: true as const, result }
  })
}

/** Staff or the automated screenshot verifier decides the outcome, including disputed and solo matches. */
export async function forceSettle(
  matchId: string,
  input: { winnerSide: unknown; proofUrl?: unknown; settledBy: string },
  database: Db = db,
) {
  const winnerSide = parseSide(input.winnerSide)
  const proofUrl = parseProofUrl(input.proofUrl)
  return database.transaction(async (tx) => {
    const [match] = await tx.select().from(arenaMatches).where(eq(arenaMatches.id, matchId)).for('update').limit(1)
    if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
    if (match.status === 'settled') throw new FintechError(409, 'This match was already settled.', 'already_settled')
    return settleLocked(tx, match, { winnerSide, proofUrl, settledBy: input.settledBy })
  })
}

/** Cancels a match and returns every locked backing to its backer's available balance. */
export async function refundMatch(matchId: string, reason: string, database: Db = db) {
  return database.transaction(async (tx) => {
    const [match] = await tx.select().from(arenaMatches).where(eq(arenaMatches.id, matchId)).for('update').limit(1)
    if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
    if (match.status === 'settled' || match.status === 'cancelled') throw new FintechError(409, 'This match cannot be refunded.', 'match_closed')
    await refundTicket(tx, matchId)

    const backers = await tx.select().from(arenaMatchBackers).where(eq(arenaMatchBackers.matchId, matchId))
    if (backers.length > 0) {
      const walletRows = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.userId, backers.map((b) => b.backerId)))
        .orderBy(asc(wallets.userId))
        .for('update')
      const walletOf = new Map(walletRows.map((w) => [w.userId, w]))
      const legs: Leg[] = []
      for (const backer of backers) {
        const wallet = walletOf.get(backer.backerId)
        if (!wallet) throw new FintechError(500, 'Backer wallet missing.', 'wallet_missing')
        const cents = centsFromDb(backer.amount)
        const balances = await adjustWallet(tx, wallet.id, { escrow: -cents, available: cents })
        legs.push(
          { walletId: wallet.id, account: 'escrow', cents: -cents, balanceAfterCents: balances.escrow },
          { walletId: wallet.id, account: 'available', cents, balanceAfterCents: balances.available },
        )
      }
      await postJournal(tx, { type: 'backing_refund', matchId, idempotencyKey: `refund:${matchId}`, metadata: { reason }, legs })
    }
    await tx.update(arenaMatches).set({ status: 'cancelled' }).where(eq(arenaMatches.id, matchId))
    await tx.update(liveStreams).set({ status: 'ended', endedAt: new Date() }).where(and(eq(liveStreams.matchId, matchId), inArray(liveStreams.status, ['idle', 'live'])))
    await recordMessage(tx, matchId, `Match cancelled: ${reason}. Backings were refunded.`, null, 'system')
    return { refunded: backers.length }
  })
}
