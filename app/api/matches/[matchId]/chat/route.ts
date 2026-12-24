import { listChatMessages, postChatMessage } from '@/lib/arena/chat'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  return respond(async () => {
    const user = await requireArenaUser()
    const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
    return listChatMessages(user, (await params).matchId, Number.isSafeInteger(after) && after > 0 ? after : 0)
  })
}

export async function POST(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
  return respond(async () => {
    const user = await requireArenaUser()
    return postChatMessage(user, (await params).matchId, await readJson(request))
  }, { status: 201 })
}
