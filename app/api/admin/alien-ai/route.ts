import { ALIEN_AI_MODEL, runChat } from '@/lib/alien-ai/agent'
import { FintechError } from '@/lib/fintech/errors'
import { respond, readJson } from '@/lib/fintech/http'
import { requireStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

const MODES = ['conference', 'frontend_v0', 'backend_architect', 'nuance_lab', 'marketing_engine'] as const
type Mode = (typeof MODES)[number]

const MODE_BRIEF: Record<Mode, string> = {
  conference: 'Run the weekly business conference: summarize decisions, risks and next actions.',
  frontend_v0: 'Act as the front-end studio: design and review UI code and components.',
  backend_architect: 'Act as the back-end architect: review API routes, SQL and transaction safety.',
  nuance_lab: 'Act as the Nuance Lab: audit the repository for conflicts, dead code and unsafe patterns.',
  marketing_engine: 'Act as the marketing engine: draft CapCut vertical scripts and channel announcements.',
}

type IncomingMessage = { role: 'user' | 'assistant'; content: string }

const MAX_MESSAGES = 30
const MAX_CHARS = 4000
const MAX_FRAME_CHARS = 1_000_000 // ~750 KB JPEG data URL

function parseMessages(value: unknown): IncomingMessage[] {
  if (!Array.isArray(value) || value.length === 0) throw new FintechError(400, 'Send at least one message.', 'invalid_input')
  if (value.length > MAX_MESSAGES) throw new FintechError(400, 'Conversation is too long; start a new one.', 'invalid_input')
  return value.map((m) => {
    const role = (m as IncomingMessage)?.role
    const content = (m as IncomingMessage)?.content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') {
      throw new FintechError(400, 'Invalid message.', 'invalid_input')
    }
    return { role, content: content.slice(0, MAX_CHARS) }
  })
}

/** Accepts only a JPEG/PNG data URL from the founder webcam, and only within a size cap. */
function parseFrame(value: unknown): { mime: string; data: string } | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string' || value.length > MAX_FRAME_CHARS) throw new FintechError(400, 'Camera frame is too large.', 'invalid_input')
  const match = /^data:(image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/.exec(value)
  if (!match) throw new FintechError(400, 'Invalid camera frame.', 'invalid_input')
  return { mime: match[1], data: match[2] }
}

/**
 * Alien AI chat: sends the conversation (and the founder's webcam frame when on) to Gemini, with the assistants'
 * names and the selected engine mode as instructions. Super staff only; the key stays on the server.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await getSessionUser()
    if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
    await requireStaffRole(user, 'super')

    const body = await readJson(request)
    const mode: Mode = MODES.includes(body.mode as Mode) ? (body.mode as Mode) : 'conference'
    const commander = typeof body.commanderName === 'string' && body.commanderName.trim() ? body.commanderName.trim().slice(0, 40) : 'Alien AI'
    const assistants = (body.assistants ?? {}) as Record<string, unknown>
    const names = ['architect', 'referee', 'marketing'].map((k) => (typeof assistants[k] === 'string' ? String(assistants[k]).slice(0, 60) : ''))
    const messages = parseMessages(body.messages)
    const frame = parseFrame(body.imageFrameBase64)

    const system = [
      `You are ${commander}, the virtual executive of DreamGalaxyEst, a skill-based gaming platform. Never offer real-money gambling or cash prizes.`,
      `Your assistants are: ${names.filter(Boolean).join('; ') || 'none named'}.`,
      MODE_BRIEF[mode],
      frame ? 'The founder camera frame is attached: describe only what is visible and relevant.' : '',
    ].filter(Boolean).join('\n')

    const reply = await runChat({ system, messages, frame })

    return { reply, engine: `Gemini via AI Gateway (${ALIEN_AI_MODEL})`, mode }
  })
}
