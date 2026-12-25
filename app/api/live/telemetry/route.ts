import { respond } from '@/lib/fintech/http'
import { requireUser } from '@/lib/session'
import { getArenaTelemetry } from '@/lib/social/live'

export const dynamic = 'force-dynamic'

/** The signed-in broadcaster's own tier and CloutBucks backing, for the arena HUD around their stream. */
export async function GET() {
  return respond(async () => {
    const user = await requireUser()
    return getArenaTelemetry(user.id)
  })
}
