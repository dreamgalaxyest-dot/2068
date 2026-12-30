import { requireArenaUser, respond } from '@/lib/fintech/http'
import { getFriendCallState } from '@/lib/social/facetime'

export const dynamic = 'force-dynamic'

/** Incoming ring, the caller's own live call, and call preferences. Polled by the global FaceTime layer. */
export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    return getFriendCallState(user.id)
  })
}
