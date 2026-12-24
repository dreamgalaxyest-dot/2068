import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import { HttpError } from '@/lib/session'

export type AccountLock = {
  locked: boolean
  reason: string | null
  lockedAt: string | null
  until: string | null
}

const UNLOCKED: AccountLock = { locked: false, reason: null, lockedAt: null, until: null }

/** Account locks (`accountLocks/{userId}`) freeze queue/backing/matches during disputes or enforcement. */
export async function getAccountLock(userId: string): Promise<AccountLock> {
  if (!isStoreConfigured()) return UNLOCKED
  try {
    const snap = await store().collection('accountLocks').doc(userId).get()
    if (!snap.exists) return UNLOCKED
    const d = snap.data() ?? {}
    if (!d.locked) return UNLOCKED
    const until = d.until ? d.until.toDate?.() ?? new Date(d.until) : null
    if (until && until.getTime() < Date.now()) return UNLOCKED
    return {
      locked: true,
      reason: typeof d.reason === 'string' ? d.reason : 'Account restricted',
      lockedAt: d.lockedAt?.toDate?.().toISOString?.() ?? null,
      until: until ? until.toISOString() : null,
    }
  } catch (error) {
    console.error('[account-lock] lookup failed', error)
    return UNLOCKED
  }
}

export async function assertNotLocked(userId: string): Promise<void> {
  const lock = await getAccountLock(userId)
  if (lock.locked) {
    throw new HttpError(403, `${lock.reason ?? 'Your account is locked'}. Contact support to resolve it.`)
  }
}
