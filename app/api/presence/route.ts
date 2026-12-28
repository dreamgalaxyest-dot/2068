import { getOnlineCount, getOnlinePlayers, leavePresence, touchPresence } from '@/lib/presence'
import { getSessionUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Heartbeat: marks the signed-in player as online. `{ leave: true }` is sent on tab close. */
export async function POST(request: Request) {
  try {
    const user = await getSessionUser()
    if (!user) return Response.json({ ok: false }, { status: 401 })
    const body = (await request.json().catch(() => null)) as { leave?: boolean } | null
    if (body?.leave === true) await leavePresence(user.id)
    else await touchPresence({ id: user.id, name: user.name, email: user.email })
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[presence] heartbeat failed', error)
    return Response.json({ ok: false, error: 'Presence is unavailable.' }, { status: 500 })
  }
}

/** Global live counter: players online in the last 10 seconds, plus the online roster. */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const wantsRoster = url.searchParams.get('players') === '1'
  // The count is public; the roster of named players is only for signed-in players.
  if (wantsRoster && !(await getSessionUser())) {
    return Response.json({ ok: false, error: 'Sign in to see who is online.' }, { status: 401 })
  }
  const [online, players] = await Promise.all([
    getOnlineCount(),
    wantsRoster ? getOnlinePlayers() : Promise.resolve(undefined),
  ])
  return Response.json(
    players ? { online, players } : { online },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
