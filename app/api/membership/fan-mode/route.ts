import { getMembership, setFanMode } from '@/lib/access'
import { FintechError } from '@/lib/fintech/errors'
import { respond } from '@/lib/fintech/http'
import { getSessionUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

/**
 * "Continue in Fan Mode": spectate, chat and back players, but no competing. Only a lapsed account can opt in:
 * members never need it, and a player still in the free month would lock themselves out of competing with no
 * way back short of subscribing.
 */
export async function POST() {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    const current = await getMembership(user)
    if (current.membershipStatus !== 'EXPIRED') return current
    await setFanMode(user.id, true)
    return getMembership(user)
  })
}
