import { requireArenaUser, respond } from '@/lib/fintech/http'
import { listCallsForUser, touchOrbitPresence } from '@/lib/social/orbit'

export const dynamic = 'force-dynamic'

/** Every ringing or active Orbit call in the caller's threads, so incoming calls ring anywhere in Orbit. */
export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    await touchOrbitPresence(user.id).catch(() => undefined)
    return { calls: await listCallsForUser(user.id) }
  })
}
