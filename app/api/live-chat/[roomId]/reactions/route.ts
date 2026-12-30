import { createHash } from 'node:crypto'
import { readJson, respond } from '@/lib/fintech/http'
import { getLiveUser } from '@/lib/live/session-user'
import { listLiveReactions, postLiveReaction } from '@/lib/social/live-chat'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ roomId: string }> }

/** Guests can like too; their sender key is a one-way hash of the request IP so the raw IP is never stored. */
function senderKey(request: Request, userId: string | null): string {
  if (userId) return `u:${userId}`
  const forwarded = request.headers.get('x-forwarded-for') ?? ''
  const ip = forwarded.split(',')[0]?.trim() || request.headers.get('x-real-ip')?.trim() || 'unknown'
  return `ip:${createHash('sha256').update(ip).digest('hex').slice(0, 40)}`
}

export async function GET(request: Request, { params }: Ctx) {
  const { roomId } = await params
  const viewer = await getLiveUser(request.headers)
  return respond(async () => listLiveReactions(roomId, viewer?.id ?? null))
}

export async function POST(request: Request, { params }: Ctx) {
  const { roomId } = await params
  const viewer = await getLiveUser(request.headers)
  const body = await readJson(request)
  return respond(async () => {
    await postLiveReaction(viewer, senderKey(request, viewer?.id ?? null), roomId, body.emoji)
    return { ok: true }
  })
}
