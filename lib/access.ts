import 'server-only'
import { pool } from '@/lib/db'
import { isStoreConfigured, store } from '@/lib/db/doc-store'
import { HttpError, isAdminEmail, requireUser, type SessionUser } from '@/lib/session'
import type { MembershipStatus } from '@/lib/tiers'

export const TRIAL_DAYS = 30
export const DAY_MS = 86_400_000

export type AccessReason = 'staff' | 'member' | 'free_month' | 'lapsed' | 'fan_mode'
export type Access = { allowed: boolean; reason: AccessReason; freeMonthEndsAt: string | null }

/** End of the free first month, counted from the moment the auth account was created. */
export async function freeMonthEndFor(userId: string): Promise<string | null> {
  const { rows } = await pool.query<{ createdAt: Date }>('SELECT "createdAt" FROM "user" WHERE id = $1', [userId])
  const created = rows[0]?.createdAt
  return created ? new Date(new Date(created).getTime() + TRIAL_DAYS * DAY_MS).toISOString() : null
}

async function hasPaidMembership(userId: string): Promise<boolean> {
  if (!isStoreConfigured()) return false
  const data = (await store().collection('subscriptions').doc(userId).get()).data()
  if (data?.status !== 'active' && data?.status !== 'trialing') return false
  // CloutBucks passes are fixed-length, so an expired end date means the pass has lapsed.
  const end = (data.currentPeriodEnd as { toDate?: () => Date } | null)?.toDate?.()
  return Boolean(end && end.getTime() > Date.now())
}

export async function isFanMode(userId: string): Promise<boolean> {
  const { rows } = await pool.query('SELECT 1 FROM fan_mode_users WHERE user_id = $1', [userId])
  return rows.length > 0
}

export async function setFanMode(userId: string, on: boolean): Promise<void> {
  if (on) {
    await pool.query('INSERT INTO fan_mode_users (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId])
  } else {
    await pool.query('DELETE FROM fan_mode_users WHERE user_id = $1', [userId])
  }
}

/**
 * Whether the player may use the competitive side of the platform. Staff and paying members always can;
 * everyone else only until their free month ends. When neither the membership nor the signup date can be
 * read the answer is no, so a database fault never hands out free access.
 */
export async function getAccess(user: SessionUser): Promise<Access> {
  const freeMonthEndsAt = await freeMonthEndFor(user.id).catch(() => null)
  if (user.emailVerified && isAdminEmail(user.email)) return { allowed: true, reason: 'staff', freeMonthEndsAt }
  if (await hasPaidMembership(user.id).catch(() => false)) return { allowed: true, reason: 'member', freeMonthEndsAt }
  if (await isFanMode(user.id).catch(() => false)) return { allowed: false, reason: 'fan_mode', freeMonthEndsAt }
  if (freeMonthEndsAt && Date.now() < new Date(freeMonthEndsAt).getTime()) {
    return { allowed: true, reason: 'free_month', freeMonthEndsAt }
  }
  return { allowed: false, reason: 'lapsed', freeMonthEndsAt }
}

export const MEMBERSHIP_REQUIRED_MESSAGE = 'Your free month has ended. Get a DG Platform Pass with CloutBucks on the Membership page to keep playing.'
export const FAN_MODE_MESSAGE = 'You are in Fan Mode. Get a DG Platform Pass with CloutBucks on the Membership page to compete.'

export type Membership = {
  membershipStatus: MembershipStatus
  freeTrialExpired: boolean
  freeMonthEndsAt: string | null
}

/** Status for route protection: ACTIVE_MEMBER, FREE_TRIAL, EXPIRED or FAN_MODE. */
export async function getMembership(user: SessionUser): Promise<Membership> {
  const access = await getAccess(user)
  const membershipStatus: MembershipStatus =
    access.reason === 'staff' || access.reason === 'member'
      ? 'ACTIVE_MEMBER'
      : access.reason === 'fan_mode'
        ? 'FAN_MODE'
        : access.reason === 'free_month'
          ? 'FREE_TRIAL'
          : 'EXPIRED'
  return { membershipStatus, freeTrialExpired: access.reason === 'lapsed', freeMonthEndsAt: access.freeMonthEndsAt }
}

/**
 * Use in place of requireUser() for gameplay and anything that moves new money in. Account, billing,
 * support, withdrawals and account deletion stay on requireUser() so a lapsed player is never locked
 * out of their own account or funds.
 */
export async function requireAccess(): Promise<SessionUser> {
  const user = await requireUser()
  const access = await getAccess(user)
  if (!access.allowed) throw new HttpError(402, access.reason === 'fan_mode' ? FAN_MODE_MESSAGE : MEMBERSHIP_REQUIRED_MESSAGE)
  return user
}
