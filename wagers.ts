import { sql } from 'drizzle-orm'
import type { Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'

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

type BalanceRow = { user_id: string; balance: string }

async function lockBalances(tx: Tx, userIds: string[]): Promise<Map<string, number>> {
  const res = await tx.execute(
    sql`select user_id, cloutbucks_balance::text as balance from wallets where user_id in (${sql.join(userIds.map((id) => sql`${id}`), sql`, `)}) order by user_id for update`,
  )
  return new Map((res.rows as BalanceRow[]).map((r) => [r.user_id, Number(r.balance)]))
}

/** Records the poster's wager on an open challenge. Verifies `wager <= balance` before the challenge is posted. */
export async function recordWagerOffer(tx: Tx, matchId: string, userId: string, cb: number) {
  if (cb <= 0) return
  const balances = await lockBalances(tx, [userId])
  if ((balances.get(userId) ?? 0) < cb) {
    throw new FintechError(402, 'Your wager is more than your CloutBucks balance.', 'insufficient_cloutbucks')
  }
  await tx.execute(sql`insert into match_wager_offers (match_id, user_id, cloutbucks) values (${matchId}, ${userId}, ${cb})`)
}

/**
 * Locks the official match ticket the moment two competitors are paired. Any wager offered on the challenge is
 * escrowed from BOTH wallets inside the caller's transaction, so a ticket never exists half-funded.
 */
export async function lockMatchTicket(
  tx: Tx,
  t: { matchId: string; player1Id: string; player2Id: string; gameTitle: string; platform: string },
) {
  const offer = await tx.execute(sql`select cloutbucks::int as cb from match_wager_offers where match_id = ${t.matchId} for update`)
  const wager = Number((offer.rows[0] as { cb?: number } | undefined)?.cb ?? 0)

  if (wager > 0) {
    const balances = await lockBalances(tx, [t.player1Id, t.player2Id])
    for (const id of [t.player1Id, t.player2Id]) {
      if ((balances.get(id) ?? 0) < wager) {
        throw new FintechError(402, `Both competitors need at least ${wager.toLocaleString('en-US')} CB to cover this wager.`, 'insufficient_cloutbucks')
      }
    }
    for (const id of [t.player1Id, t.player2Id]) {
      await tx.execute(sql`update wallets set cloutbucks_balance = cloutbucks_balance - ${wager}, updated_at = now() where user_id = ${id}`)
      await tx.execute(
        sql`insert into cloutbucks_ledger (user_id, kind, delta, match_id, note) values (${id}, 'wager_lock', ${-wager * 100}, ${t.matchId}, 'Wager escrowed into match ticket')`,
      )
    }
  }
  await tx.execute(
    sql`insert into match_tickets (match_id, game_title, platform, player1_id, player2_id, wager_cloutbucks)
        values (${t.matchId}, ${t.gameTitle}, ${t.platform}, ${t.player1Id}, ${t.player2Id}, ${wager})
        on conflict (match_id) do nothing`,
  )
  await tx.execute(sql`delete from match_wager_offers where match_id = ${t.matchId}`)
}

/** Pays the escrowed pool to the winner. Idempotent: only a still-locked ticket settles. */
export async function settleTicket(tx: Tx, matchId: string, winnerId: string | null) {
  const res = await tx.execute(
    sql`update match_tickets set status = 'settled', settled_at = now(), winner_id = ${winnerId}
        where match_id = ${matchId} and status = 'locked' returning wager_cloutbucks::int as wager`,
  )
  const wager = Number((res.rows[0] as { wager?: number } | undefined)?.wager ?? 0)
  if (!res.rows[0] || wager <= 0 || !winnerId) return
  const pot = wager * 2
  await tx.execute(sql`update wallets set cloutbucks_balance = cloutbucks_balance + ${pot}, updated_at = now() where user_id = ${winnerId}`)
  await tx.execute(
    sql`insert into cloutbucks_ledger (user_id, kind, delta, match_id, note) values (${winnerId}, 'wager_win', ${pot * 100}, ${matchId}, 'Match ticket payout')`,
  )
}

/** Returns each player's wager when a match is cancelled. */
export async function refundTicket(tx: Tx, matchId: string) {
  const res = await tx.execute(
    sql`update match_tickets set status = 'refunded', settled_at = now()
        where match_id = ${matchId} and status = 'locked'
        returning wager_cloutbucks::int as wager, player1_id, player2_id`,
  )
  const row = res.rows[0] as { wager: number; player1_id: string; player2_id: string } | undefined
  if (!row || row.wager <= 0) return
  for (const id of [row.player1_id, row.player2_id]) {
    await tx.execute(sql`update wallets set cloutbucks_balance = cloutbucks_balance + ${row.wager}, updated_at = now() where user_id = ${id}`)
    await tx.execute(
      sql`insert into cloutbucks_ledger (user_id, kind, delta, match_id, note) values (${id}, 'wager_refund', ${row.wager * 100}, ${matchId}, 'Match cancelled - wager returned')`,
    )
  }
}
