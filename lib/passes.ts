import 'server-only'
import { DAY_MS } from '@/lib/access'
import { pool } from '@/lib/db'
import { isStoreConfigured, store } from '@/lib/db/doc-store'
import { createNotifications } from '@/lib/notifications'
import { HttpError, type SessionUser } from '@/lib/session'
import { PASSES, RENEW_WINDOW_DAYS, formatCb, isPassId } from '@/lib/pass-catalog'

const toMs = (value: unknown): number => {
  const date = (value as { toDate?: () => Date } | null)?.toDate?.() ?? (value instanceof Date ? value : null)
  return date ? date.getTime() : 0
}

/**
 * Buys a pass with CloutBucks. The wallet row is locked first, so the balance check, the debit, the ledger
 * entry and the membership write succeed or fail together and two clicks can never charge twice.
 */
export async function purchasePass(user: SessionUser, passId: unknown): Promise<{ expiresAt: string }> {
  if (!isPassId(passId)) throw new HttpError(400, 'Choose the 30-day or annual pass.')
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
  const pass = PASSES[passId]
  const ref = store().collection('subscriptions').doc(user.id)

  const client = await pool.connect()
  let expiresAt: Date
  try {
    await client.query('BEGIN')
    await client.query('insert into wallets (user_id) values ($1) on conflict do nothing', [user.id])
    const wallet = await client.query<{ balance: number }>(
      'select cloutbucks_balance::float8 as balance from wallets where user_id = $1 for update',
      [user.id],
    )
    const balance = Number(wallet.rows[0]?.balance ?? 0)

    const current = (await ref.get()).data()
    const now = Date.now()
    const currentEnd = toMs(current?.currentPeriodEnd)
    const live = (current?.status === 'active' || current?.status === 'trialing') && currentEnd > now
    if (live && currentEnd - now > RENEW_WINDOW_DAYS * DAY_MS) {
      throw new HttpError(409, `Your pass is active until ${new Date(currentEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. You can renew in its last ${RENEW_WINDOW_DAYS} days.`)
    }
    if (balance < pass.costCb) {
      throw new HttpError(402, `You need ${formatCb(pass.costCb)} for this pass and have ${formatCb(balance)}.`)
    }

    expiresAt = new Date((live ? currentEnd : now) + pass.days * DAY_MS)
    await client.query('update wallets set cloutbucks_balance = cloutbucks_balance - $2, updated_at = now() where user_id = $1', [user.id, pass.costCb])
    await client.query(
      `insert into cloutbucks_ledger (user_id, kind, delta, note) values ($1, 'pass_purchase', $2, $3)`,
      [user.id, -pass.costCb * 100, `${pass.label} bought with CloutBucks`],
    )
    await ref.set(
      {
        userId: user.id,
        status: 'active',
        plan: pass.id,
        source: 'cloutbucks',
        currentPeriodEnd: expiresAt,
        trialEnd: null,
        cancelAtPeriodEnd: true,
        rejectionReason: null,
        updatedAt: new Date(),
      },
      { merge: true },
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }

  await createNotifications([
    {
      userId: user.id,
      type: 'membership',
      title: 'Pass activated',
      message: `${pass.label} is active until ${expiresAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`,
      link: '/partners/activate',
    },
  ]).catch(() => undefined)

  return { expiresAt: expiresAt.toISOString() }
}
