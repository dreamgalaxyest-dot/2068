import 'server-only'
import { eq, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { getAuth } from '@/lib/auth'
import { db } from '@/lib/db'
import { linkedAccounts, notifications, policyAcceptances, user, userSettings } from '@/lib/db/schema'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import { deleteNotificationsFor } from '@/lib/notifications'
import { assertNotLocked, clearFailures, recordFailure } from '@/lib/rate-limit'
import { HttpError, requireUser } from '@/lib/session'

const ACTIVE = ['crowdfunding', 'funded', 'live']
const PASSWORD_MAX_FAILURES = 5
const PASSWORD_LOCK_MS = 15 * 60 * 1000

/**
 * Re-authenticates the signed-in user. Throws 403 on a wrong password without touching the session, and 429
 * once the account has had too many wrong attempts, so a stolen session cannot be used to guess the password.
 */
export async function verifyCurrentPassword(password: unknown): Promise<void> {
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'Enter your current password.')
  const { id } = await requireUser()
  const key = `password:${id}`
  await assertNotLocked(key, PASSWORD_MAX_FAILURES)
  try {
    await getAuth().api.verifyPassword({ body: { password }, headers: await headers() })
  } catch {
    await recordFailure(key, PASSWORD_LOCK_MS)
    throw new HttpError(403, 'That password is not correct.')
  }
  await clearFailures(key)
}

/** Reasons the account cannot be removed yet: money or other players still depend on it. */
export async function findDeletionBlockers(userId: string): Promise<string[]> {
  if (!isStoreConfigured()) return []
  const fs = store()
  const blockers: string[] = []

  const active = await fs.collection('scheduledMatches').where('status', 'in', ACTIVE).get()
  const involved = active.docs.filter((d) => {
    const data = d.data()
    return data.hostId === userId || (Array.isArray(data.playerIds) && data.playerIds.includes(userId))
  })
  if (involved.length) {
    blockers.push(
      `Playing in ${involved.length} open match${involved.length === 1 ? '' : 'es'}. Leave or finish ${involved.length === 1 ? 'it' : 'them'} first.`,
    )
  }

  if (active.docs.length) {
    const pledges = await fs.getAll(...active.docs.map((d) => d.ref.collection('backers').doc(userId)))
    const open = pledges.filter((s) => s.exists && s.data()?.payment !== 'refunded').length
    if (open) blockers.push(`Backing ${open} open match${open === 1 ? '' : 'es'} with funds in escrow.`)
  }

  const loans = await fs.collection('extraLedger').where('backerId', '==', userId).where('kind', '==', 'loan').limit(100).get()
  const owedToYou = loans.docs.filter((d) => d.data().status === 'open').length
  if (owedToYou) blockers.push(`${owedToYou} extra-backing loan${owedToYou === 1 ? ' is' : 's are'} still being repaid to you.`)
  const debts = await fs.collection('extraLedger').where('playerId', '==', userId).where('kind', '==', 'loan').limit(100).get()
  const youOwe = debts.docs.filter((d) => d.data().status === 'open').length
  if (youOwe) blockers.push(`You still owe ${youOwe} extra-backing loan${youOwe === 1 ? '' : 's'}.`)

  const payouts = await fs.collection('payouts').where('userId', '==', userId).limit(200).get()
  const unpaid = payouts.docs.filter((d) => ['pending', 'approved', 'processing'].includes(String(d.data().status))).length
  if (unpaid) blockers.push(`${unpaid} payout${unpaid === 1 ? ' is' : 's are'} still waiting to be sent to you.`)

  return blockers
}

/**
 * Anonymizes personal records and removes the login. Wallet, escrow, rating and audit ledgers are kept
 * and reference only the opaque user id, so financial history stays intact.
 */
export async function eraseAccount(userId: string): Promise<void> {
  // Checked again here so the guard holds for every caller and for pledges made after the route's own check.
  // Nothing is written until this passes; the steps below are idempotent, so a failed run can be retried.
  if ((await findDeletionBlockers(userId)).length) {
    throw new HttpError(409, 'This account still has open matches or funds in escrow.')
  }
  const anonymousTag = `deleted_${userId.slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, '')}`

  if (isStoreConfigured()) {
    const fs = store()
    const now = new Date()
    const userRef = fs.collection('users').doc(userId)
    const snap = await userRef.get()
    const oldTag = snap.exists ? String(snap.data()?.tag ?? '') : ''
    const batch = fs.batch()
    if (oldTag) batch.delete(fs.collection('usernames').doc(oldTag.toLowerCase()))
    batch.set(
      userRef,
      {
        userId,
        deleted: true,
        deletedAt: now,
        tag: anonymousTag,
        displayName: 'Deleted user',
        bio: '',
        city: '',
        state: '',
        twitch: '',
        youtube: '',
        mainGame: '',
        avatar: 'nova',
        updatedAt: now,
      },
      { merge: false },
    )
    batch.delete(fs.collection('staff').doc(userId))
    batch.delete(fs.collection('payoutAccounts').doc(userId))
    await batch.commit()
    await deleteNotificationsFor(userId).catch((error) => console.error('[account-deletion] notification cleanup failed', error))

    const finished = await fs.collection('scheduledMatches').where('playerIds', 'array-contains', userId).limit(200).get()
    await Promise.all(
      finished.docs.map(async (doc) => {
        if (ACTIVE.includes(String(doc.data().status))) return
        const players = Array.isArray(doc.data().players) ? doc.data().players : []
        await doc.ref.update({
          players: players.map((p: { id?: string; name?: string }) => (p.id === userId ? { ...p, name: 'Deleted user' } : p)),
        })
      }),
    )
  }

  await db.transaction(async (tx) => {
    await tx.delete(notifications).where(eq(notifications.userId, userId))
    await tx.delete(userSettings).where(eq(userSettings.userId, userId))
    await tx.delete(linkedAccounts).where(eq(linkedAccounts.userId, userId))
    // Keep which versions were accepted and when, drop the network metadata.
    await tx.update(policyAcceptances).set({ ip: null, userAgent: null }).where(eq(policyAcceptances.userId, userId))

    // Unstarted, unfunded arena matches the user posted leave nothing worth keeping; they would otherwise block the delete.
    await tx.execute(sql`delete from matchmaking_queue where user_id = ${userId}`)
    await tx.execute(sql`delete from live_stream_reactions where user_id = ${userId}`)
    await tx.execute(sql`
      delete from arena_matches m
      where m.host_id = ${userId}
        and m.status = 'open'
        and m.escrow_total = 0
        and not exists (select 1 from ledger_transactions l where l.match_id = m.id)
        and not exists (select 1 from live_streams s where s.match_id = m.id)
        and not exists (select 1 from matchmaking_queue q where q.match_id = m.id)
    `)

    // Settled matches, withdrawals and escrow history reference the user without a cascade and must stay for the
    // financial record. When any remain, anonymize the login row instead of deleting it.
    const retained = await tx.execute(sql`
      select (
        exists (select 1 from arena_match_participants where user_id = ${userId})
        or exists (select 1 from arena_matches where host_id = ${userId} or winner_id = ${userId})
        or exists (select 1 from arena_match_backers where backer_id = ${userId} or backed_user_id = ${userId})
        or exists (select 1 from live_streams where broadcaster_id = ${userId})
        or exists (select 1 from match_chat_messages where user_id = ${userId})
        or exists (select 1 from withdrawals where user_id = ${userId})
        or exists (select 1 from ledger_transactions where wallet_id in (select id from wallets where user_id = ${userId}))
      ) as retained
    `)

    if (retained.rows[0]?.retained === true) {
      // Removing sessions and credentials revokes every login; the scrubbed row keeps the history's foreign keys valid.
      await tx.execute(sql`delete from session where "userId" = ${userId}`)
      await tx.execute(sql`delete from account where "userId" = ${userId}`)
      await tx
        .update(user)
        .set({ name: 'Deleted user', email: `deleted+${userId}@deleted.invalid`, emailVerified: false, image: null, updatedAt: new Date() })
        .where(eq(user.id, userId))
      return
    }

    // Sessions and credential rows cascade from the auth user, which revokes every active login.
    await tx.delete(user).where(eq(user.id, userId))
  })
}
