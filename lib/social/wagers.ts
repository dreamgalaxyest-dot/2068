import { sql } from 'drizzle-orm'
import type { Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { drizzleQ, escrowStake, refundTicketCore, settleTicketCore, type TicketSettlement } from '@/lib/social/ticket-escrow'

export const MAX_WAGER_CB = 100_000

/** Whole CloutBucks only. Wallet columns hold CB with two decimals; ledger deltas are in hundredths. */
export function parseWagerCb(value: unknown): number {
  if (value === undefined || value === null || value === '') return 0
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0 || n > MAX_WAGER_CB) {
    throw new FintechError(400, `Wager must be a whole number of CloutBucks between 0 and ${MAX_WAGER_CB.toLocaleString('en-US')}.`, 'invalid_wager')
  }
  return n
}

/**
 * Records the poster's wager on an open challenge and holds the stake in escrow immediately, so the CB can no
 * longer be spent elsewhere while the challenge waits for an opponent.
 */
export async function recordWagerOffer(tx: Tx, matchId: string, userId: string, cb: number) {
  if (cb <= 0) return
  await tx.execute(sql`insert into match_wager_offers (match_id, user_id, cloutbucks, escrowed) values (${matchId}, ${userId}, ${cb}, true)`)
  await escrowStake(drizzleQ(tx), matchId, userId, cb)
}

/**
 * Locks the official match ticket the moment two competitors are paired. The poster's stake is already in
 * escrow; the challenger's is taken now. The ticket is locked in stone in the same transaction, so a ticket never
 * exists half-funded or editable.
 */
export async function lockMatchTicket(
  tx: Tx,
  t: { matchId: string; player1Id: string; player2Id: string; gameTitle: string; platform: string },
) {
  const q = drizzleQ(tx)
  const offer = await tx.execute(sql`select cloutbucks::int as cb from match_wager_offers where match_id = ${t.matchId} for update`)
  const wager = Number((offer.rows[0] as { cb?: number } | undefined)?.cb ?? 0)

  if (wager > 0) {
    // Idempotent per user: a poster whose stake was escrowed at creation is not charged twice.
    for (const id of [t.player1Id, t.player2Id].sort()) await escrowStake(q, t.matchId, id, wager)
  }
  await tx.execute(
    sql`insert into match_tickets (match_id, game_title, platform, player1_id, player2_id, wager_cloutbucks, locked_in_stone_at)
        values (${t.matchId}, ${t.gameTitle}, ${t.platform}, ${t.player1Id}, ${t.player2Id}, ${wager}, now())
        on conflict (match_id) do nothing`,
  )
  await tx.execute(sql`delete from match_wager_offers where match_id = ${t.matchId}`)
}

/** True when the match has a locked two-player ticket, whose SR reward replaces rating-formula changes. */
export async function hasLockedTicket(tx: Tx, matchId: string): Promise<boolean> {
  const res = await tx.execute(sql`select 1 from match_tickets where match_id = ${matchId} and status = 'locked' and player2_id is not null limit 1`)
  return res.rows.length > 0
}

/**
 * Pays the escrowed pot to the winner and awards +100 SR to the winner and +25 SR to the loser.
 * Idempotent: only a still-locked ticket settles.
 */
export async function settleTicket(tx: Tx, matchId: string, winnerId: string | null): Promise<TicketSettlement> {
  return settleTicketCore(drizzleQ(tx), matchId, winnerId)
}

/** Returns each held stake when a match is cancelled, including a challenge that never found an opponent. */
export async function refundTicket(tx: Tx, matchId: string) {
  await refundTicketCore(drizzleQ(tx), matchId)
}
