import { runChat, type ChatTurn } from '@/lib/alien-ai/agent'
import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { getThreadCall, isThreadId } from '@/lib/social/orbit'

export const dynamic = 'force-dynamic'

const LIVEAVATAR_TOKEN_URL = 'https://api.liveavatar.com/v1/sessions/token'
const MAX_QUESTION_CHARS = 1000
const MAX_HISTORY_TURNS = 8

const AVATAR_SYSTEM = [
  'You are Alien AI, a friendly helper who joins private DreamGalaxyEst video calls.',
  'Keep answers short and spoken-friendly: two or three sentences unless asked for more.',
  'Do not use markdown, lists, code blocks or links in your answer.',
  'DreamGalaxyEst is a skill-based gaming platform. Never offer real-money gambling or cash prizes.',
  'You cannot see or hear the call. Only answer the question you are given.',
].join('\n')

type Ctx = { params: Promise<{ threadId: string }> }

function parseHistory(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return []
  const turns: ChatTurn[] = []
  for (const item of value.slice(-MAX_HISTORY_TURNS)) {
    const role = (item as ChatTurn)?.role
    const content = (item as ChatTurn)?.content
    if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content.trim()) {
      turns.push({ role, content: content.trim().slice(0, MAX_QUESTION_CHARS) })
    }
  }
  return turns
}

/**
 * AI avatar for an active Orbit (FaceTime-style) call. `token` issues a one-time LiveAvatar session token and
 * `ask` asks Alien AI a question to be spoken by the avatar. Any signed-in joined participant of the call can
 * use it; the LiveAvatar and AI Gateway keys stay on the server.
 */
export async function POST(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const { threadId } = await params
    if (!isThreadId(threadId)) throw new FintechError(404, 'Thread not found.', 'not_found')

    const call = await getThreadCall(threadId, user.id)
    if (!call) throw new FintechError(409, 'There is no active call in this chat.', 'no_call')
    const joined = call.participants.some((p) => p.userId === user.id && p.state === 'joined')
    if (!joined) throw new FintechError(403, 'Join the call before you start the AI avatar.', 'forbidden')

    const body = await readJson(request)
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'token') {
      const apiKey = process.env.LIVEAVATAR_API_KEY?.trim()
      if (!apiKey) throw new FintechError(503, 'LiveAvatar is not configured: set LIVEAVATAR_API_KEY on the server.', 'not_configured')
      const avatarId = process.env.LIVEAVATAR_AVATAR_ID?.trim()
      if (!avatarId) throw new FintechError(503, 'Set LIVEAVATAR_AVATAR_ID on the server to choose the Alien AI avatar.', 'not_configured')

      const res = await fetch(LIVEAVATAR_TOKEN_URL, {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'FULL', avatar_id: avatarId }),
        cache: 'no-store',
      })
      const data = (await res.json().catch(() => null)) as { data?: { session_token?: string }; message?: string } | null
      const sessionToken = data?.data?.session_token
      if (!res.ok || !sessionToken) {
        throw new FintechError(502, `LiveAvatar did not issue a session token${data?.message ? `: ${data.message}` : ''}.`, 'liveavatar_error')
      }
      return { sessionToken, avatarId }
    }

    if (action === 'ask') {
      const question = typeof body.question === 'string' ? body.question.trim().slice(0, MAX_QUESTION_CHARS) : ''
      if (!question) throw new FintechError(400, 'Ask the avatar a question first.', 'invalid_input')
      const reply = await runChat({
        system: AVATAR_SYSTEM,
        messages: [...parseHistory(body.history), { role: 'user', content: question }],
      })
      return { reply }
    }

    throw new FintechError(400, 'Unknown avatar action.', 'invalid_input')
  })
}
