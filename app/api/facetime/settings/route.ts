import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { getFriendCallSettings, setFriendCallSettings } from '@/lib/social/facetime'

export const dynamic = 'force-dynamic'

export async function GET() {
  return respond(async () => {
    const user = await requireArenaUser()
    return { settings: await getFriendCallSettings(user.id) }
  })
}

/** Updates Do Not Disturb and which call kinds the user accepts. */
export async function PUT(request: Request) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    const settings = await setFriendCallSettings(user.id, {
      dnd: typeof body.dnd === 'boolean' ? body.dnd : undefined,
      allowVideo: typeof body.allowVideo === 'boolean' ? body.allowVideo : undefined,
      allowAudio: typeof body.allowAudio === 'boolean' ? body.allowAudio : undefined,
    })
    return { settings }
  })
}
