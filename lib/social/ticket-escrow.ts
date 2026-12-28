import { sql } from 'drizzle-orm'
import type { Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { rankTierFor } from '@/lib/fintech/policy'
import { SR_LOSS_AWARD, SR_WIN_AWARD } from '@/lib/social/odds'

/** Minimal query function so the same escrow rules run inside a drizzle transaction or a pg client transaction. */
export type Q = (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>

/** Adapts a drizzle transaction to `Q`. Statements use $1, $2 ... placeholders. */
export function drizzleQ(tx: Tx): Q {
  return async (text, params = []) => {
    const parts = text.split(/\$(\d+)/)
    const chunks = parts.map((part, i) => (i % 2 === 0 ? sql.raw(part) : sql`${params[Number(part) - 1]}`))
    const res = await tx.execute(sql.join(chunks, sql.raw('')))
    return { rows: res.rows as Record<string, unknown>[] }
  }
}

export function pgQ(client: { query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }> }): Q {
  return async (text, params) => {
    const res = await client.query(text, params)
    return { rows: res.rows as Record<string, unknown>[] }
  }
}

const num = (value: unknown) => Number(value ?? 0)

/**
 * Holds `cb` CloutBucks from the user's wallet in escrow for this match. Idempotent per (match, user):
 * a second call is a no-op, so retries and double-clicks can never charge twice.
 */
export async function escrowStake(q: Q, matchId: string, userId: string, cb: number): Promise<boolean> {
  if (!Number.isInteger(cb) || cb <= 0) return false
  // Serialize with release/refund/settle: a ticket that is no longer locked can never take a new stake.
  const ticket = await q(`select status from match_tickets where match_id = $1 for update`, [matchId])
  if (ticket.rows[0] && ticket.rows[0].status !== 'locked') return false
  const inserted = await q(
    `insert into cb_escrow_ledger (match_id, user_id, kind, amount_cb, idempotency_key, note)
     values ($1, $2, 'stake_lock', $3, $4, 'Stake held in match escrow')
     on conflict (idempotency_key) do nothing returning id`,
    [matchId, userId, cb, `stake:${matchId}:${userId}`],
  )
  const entry = inserted.rows[0]
  if (!entry) return false

  const wallet = await q(`select cloutbucks_balance::float8 as balance from wallets where user_id = $1 for update`, [userId])
  const balance = num(wallet.rows[0]?.balance)
  if (!wallet.rows[0] || balance < cb) {
    throw new FintechError(402, `You need at least ${cb.toLocaleString('en-US')} CB to cover this stake.`, 'insufficient_cloutbucks')
  }
  await q(`update wallets set cloutbucks_balance = cloutbucks_balance - $2, updated_at = now() where user_id = $1`, [userId, cb])
  await q(
    `insert into cloutbucks_ledger (user_id, kind, delta, match_id, note) values ($1, 'wager_lock', $2, $3, 'Stake held in match escrow')`,
    [userId, -cb * 100, matchId],
  )
  await q(`update cb_escrow_ledger set balance_after = $2 where id = $1`, [entry.id, balance - cb])
  return true
}

/** Releases everything held in escrow for the match: to the winner (payout) or back to each staker (refund). */
export async function releaseEscrow(q: Q, matchId: string, outcome: { winnerId: string } | 'refund'): Promise<number> {
  await q(`select 1 from match_tickets where match_id = $1 for update`, [matchId])
  const done = await q(`select 1 from cb_escrow_ledger where match_id = $1 and kind in ('payout_release', 'refund_release') limit 1`, [matchId])
  if (done.rows[0]) return 0
  const stakes = await q(`select user_id, amount_cb::int as amount from cb_escrow_ledger where match_id = $1 and kind = 'stake_lock' order by id`, [matchId])
  if (stakes.rows.length === 0) return 0

  const credit = async (userId: string, amount: number, kind: 'payout_release' | 'refund_release', key: string, note: string) => {
    const wallet = await q(
      `update wallets set cloutbucks_balance = cloutbucks_balance + $2, updated_at = now() where user_id = $1 returning cloutbucks_balance::float8 as balance`,
      [userId, amount],
    )
    if (!wallet.rows[0]) throw new FintechError(500, 'Escrow release failed: wallet not found.', 'wallet_missing')
    await q(
      `insert into cloutbucks_ledger (user_id, kind, delta, match_id, note) values ($1, $2, $3, $4, $5)`,
      [userId, kind === 'payout_release' ? 'wager_win' : 'wager_refund', amount * 100, matchId, note],
    )
    await q(
      `insert into cb_escrow_ledger (match_id, user_id, kind, amount_cb, balance_after, idempotency_key, note) values ($1, $2, $3, $4, $5, $6, $7)`,
      [matchId, userId, kind, amount, wallet.rows[0]?.balance ?? null, key, note],
    )
  }

  const pot = stakes.rows.reduce((sum, row) => sum + num(row.amount), 0)
  if (outcome === 'refund') {
    for (const row of stakes.rows) {
      await credit(String(row.user_id), num(row.amount), 'refund_release', `refund:${matchId}:${row.user_id}`, 'Match cancelled - stake returned')
    }
  } else {
    await credit(outcome.winnerId, pot, 'payout_release', `payout:${matchId}`, 'Match ticket payout')
  }
  return pot
}

/** Marks the ticket as locked in stone once both competitors are confirmed. No-op until a second player exists. */
export async function lockInStone(q: Q, matchId: string): Promise<boolean> {
  const res = await q(
    `update match_tickets set locked_in_stone_at = now()
      where match_id = $1 and player2_id is not null and locked_in_stone_at is null returning id`,
    [matchId],
  )
  return res.rows.length > 0
}

export async function isLockedInStone(q: Q, matchId: string): Promise<boolean> {
  const res = await q(`select 1 from match_tickets where match_id = $1 and locked_in_stone_at is not null and status = 'locked' limit 1`, [matchId])
  return res.rows.length > 0
}

async function awardSr(q: Q, userId: string, delta: number) {
  const res = await q(`select skill_rating, backer_rating from user_profiles where user_id = $1 for update`, [userId])
  const row = res.rows[0]
  if (!row) return
  const next = Math.max(0, num(row.skill_rating) + delta)
  await q(`update user_profiles set skill_rating = $2, rank_tier = $3, updated_at = now() where user_id = $1`, [
    userId,
    next,
    rankTierFor(next, num(row.backer_rating)),
  ])
}

export type TicketSettlement = { settled: boolean; srAwarded: boolean; potCb: number }

/**
 * Completes a locked ticket exactly once: pays the escrowed pot to the winner and awards +100 SR to the winner
 * and +25 SR to the loser. A draw (no winner) refunds both stakes. Repeat calls change nothing.
 */
export async function settleTicketCore(q: Q, matchId: string, winnerId: string | null): Promise<TicketSettlement> {
  if (!winnerId) {
    const refunded = await refundTicketCore(q, matchId)
    return { settled: false, srAwarded: false, potCb: refunded }
  }
  const found = await q(`select player1_id, player2_id, status from match_tickets where match_id = $1 for update`, [matchId])
  const current = found.rows[0]
  if (!current || current.status !== 'locked') return { settled: false, srAwarded: false, potCb: 0 }
  const entrants = [current.player1_id, current.player2_id].map((id) => (id == null ? null : String(id)))
  if (!entrants.includes(winnerId)) {
    throw new FintechError(400, 'The winner must be one of the two players on this ticket.', 'invalid_winner')
  }
  const res = await q(
    `update match_tickets set status = 'settled', settled_at = now(), winner_id = $2
      where match_id = $1 and status = 'locked' returning player1_id, player2_id`,
    [matchId, winnerId],
  )
  const ticket = res.rows[0]
  if (!ticket) return { settled: false, srAwarded: false, potCb: 0 }

  const potCb = await releaseEscrow(q, matchId, { winnerId })
  const players = [ticket.player1_id, ticket.player2_id].filter((id): id is string => typeof id === 'string' && id.length > 0)
  const bothSides = players.length === 2
  if (bothSides) {
    for (const id of [...players].sort()) await awardSr(q, id, id === winnerId ? SR_WIN_AWARD : SR_LOSS_AWARD)
  }
  return { settled: true, srAwarded: bothSides, potCb }
}

/** Returns every held stake. Works for a locked ticket and for an open challenge that never found an opponent. */
export async function refundTicketCore(q: Q, matchId: string): Promise<number> {
  await q(`select 1 from match_tickets where match_id = $1 for update`, [matchId])
  await q(`update match_tickets set status = 'refunded', settled_at = now() where match_id = $1 and status = 'locked'`, [matchId])
  return releaseEscrow(q, matchId, 'refund')
}
