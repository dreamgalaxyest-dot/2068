import { eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { userProfiles } from '@/lib/db/schema'
import { requireArenaUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

const ONLINE_WINDOW_SECONDS = 90

/** Heartbeat: marks the signed-in player as online. */
export async function POST() {
  return respond(async () => {
    const user = await requireArenaUser()
    await db.update(userProfiles).set({ lastSeenAt: sql`now()` }).where(eq(userProfiles.userId, user.id))
    return { ok: true }
  })
}

/** Number of players seen in the last 90 seconds (matchmaking presence radar). */
export async function GET() {
  return respond(async () => {
    await requireArenaUser()
    const result = await db.execute(
      sql`select count(*)::int as online from user_profiles where last_seen_at > now() - make_interval(secs => ${ONLINE_WINDOW_SECONDS})`,
    )
    const rows = (result as unknown as { rows?: { online: number }[] }).rows ?? (result as unknown as { online: number }[])
    return { online: Number(rows[0]?.online ?? 0) }
  })
}
