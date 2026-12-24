import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import { getSessionUser, HttpError, type SessionUser } from '@/lib/session'
import { OFFICIAL_TIERS, type MembershipStatus } from '@/lib/tiers'

export const MEMBERSHIP_REQUIRED_MESSAGE = 'An active membership is required to compete.'
export const FAN_MODE_MESSAGE = 'Fan Mode accounts cannot compete. Switch back to competitor mode to continue.'

export type AccessReason = 'ok' | 'unauthenticated' | 'fan_mode' | 'membership_required'

export type Access = {
  allowed: boolean
  reason: AccessReason
  membershipStatus: MembershipStatus
}

export type Membership = {
  membershipStatus: MembershipStatus
  plan?: string
  currentPeriodEnd?: string | null
}

const TRIAL_DAYS = 7

/** Reads the membership document (`memberships/{userId}`), falling back to the tier-based lifecycle. */
export async function getMembership(user: SessionUser): Promise<Membership> {
  if (isStoreConfigured()) {
    try {
      const snap = await store().collection('memberships').doc(user.id).get()
      const d = snap.exists ? snap.data() : null
      if (d && typeof d.membershipStatus === 'string') {
        return { membershipStatus: d.membershipStatus as MembershipStatus, plan: d.plan, currentPeriodEnd: d.currentPeriodEnd ?? null }
      }
    } catch (error) {
      console.error('[access] membership lookup failed', error)
    }
  }
  // No stored membership: competitors get a trial window after sign-up, then expire.
  const created = (user as { createdAt?: Date | string }).createdAt
  if (created) {
    const ageDays = (Date.now() - new Date(created).getTime()) / 86_400_000
    if (ageDays <= TRIAL_DAYS) return { membershipStatus: 'FREE_TRIAL' }
  }
  return { membershipStatus: 'EXPIRED' }
}

export async function getAccess(session: SessionUser): Promise<Access> {
  const membership = await getMembership(session)
  const status = membership.membershipStatus
  if (status === 'FAN_MODE') return { allowed: false, reason: 'fan_mode', membershipStatus: status }
  if (status === 'EXPIRED') return { allowed: false, reason: 'membership_required', membershipStatus: status }
  return { allowed: true, reason: 'ok', membershipStatus: status }
}

/** Signed-in user who is allowed to compete (trial or active member). Throws HttpError otherwise. */
export async function requireAccess(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw new HttpError(401, 'Sign in required.')
  const access = await getAccess(user)
  if (!access.allowed) {
    if (access.reason === 'fan_mode') throw new HttpError(403, FAN_MODE_MESSAGE)
    throw new HttpError(402, MEMBERSHIP_REQUIRED_MESSAGE)
  }
  return user
}

export const tierLabel = (name: string | null | undefined) => OFFICIAL_TIERS.find((t) => t.tier === name)?.tier ?? 'Bronze'
