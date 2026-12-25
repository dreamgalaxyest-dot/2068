import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { listLiveChat, postLiveChat } from '@/lib/social/live-chat'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ roomId: string }> }

export async function GET(request: Request, { params }: Ctx) {
  const { roomId } = await params
  const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
  return respond(async () => ({ messages: await listLiveChat(roomId, after) }))
}

export async function POST(request: Request, { params }: Ctx) {
  const { roomId } = await params
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    await postLiveChat(user, roomId, body.body)
    return { ok: true }
  })
}
