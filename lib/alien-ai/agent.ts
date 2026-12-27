import 'server-only'
import { FintechError } from '@/lib/fintech/errors'
import { requireStaffRole } from '@/lib/roles'
import { getSessionUser, type SessionUser } from '@/lib/session'

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`
const REQUEST_TIMEOUT_MS = 45_000
const MAX_TOOL_OUTPUT_CHARS = 20_000

export const MAX_TASK_CHARS = 4000

/** Only super staff may talk to Alien AI or any of her assistants: they read private data and can act on it. */
export async function requireSuperStaff(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw new FintechError(401, 'Sign in required.', 'unauthenticated')
  await requireStaffRole(user, 'super')
  return user
}

export type AgentTool = {
  name: string
  description: string
  parameters: Record<string, unknown>
  run: (args: Record<string, unknown>) => Promise<unknown>
}

type Part = { text?: string; functionCall?: { name: string; args?: Record<string, unknown> }; functionResponse?: unknown }
type Content = { role: 'user' | 'model'; parts: Part[] }
type GeminiResponse = { candidates?: Array<{ content?: { parts?: Part[] } }>; error?: { message?: string } }

export const EMPTY_PARAMETERS = { type: 'OBJECT', properties: {} }

/** Names typed by the founder are placed in prompts, so keep them to a single short line of plain text. */
export function cleanName(value: unknown, fallback: string, max = 60): string {
  if (typeof value !== 'string') return fallback
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').replace(/[^\p{L}\p{N}\s&().,'’\-]/gu, '').trim().slice(0, max)
  return cleaned || fallback
}

export function parseTask(body: Record<string, unknown>): string {
  const task = typeof body.task === 'string' ? body.task.trim() : ''
  if (!task) throw new FintechError(400, 'Enter an instruction first.', 'invalid_input')
  return task.slice(0, MAX_TASK_CHARS)
}

export function flag(body: Record<string, unknown>, key: string): boolean {
  return body[key] === true
}

function serializeToolOutput(value: unknown): unknown {
  const json = JSON.stringify(value ?? null, (_key, v) => (typeof v === 'bigint' ? v.toString() : v))
  if (json.length <= MAX_TOOL_OUTPUT_CHARS) return JSON.parse(json)
  return { truncated: true, preview: json.slice(0, MAX_TOOL_OUTPUT_CHARS) }
}

async function runTool(tool: AgentTool | undefined, name: string, args: Record<string, unknown>) {
  if (!tool) return { error: `Unknown tool: ${name}.` }
  try {
    return serializeToolOutput(await tool.run(args))
  } catch (error) {
    if (error instanceof FintechError) return { error: error.message }
    console.error(`[alien-ai] tool ${name} failed`, error)
    return { error: 'The tool failed. Check the server logs.' }
  }
}

async function callGemini(apiKey: string, body: Record<string, unknown>): Promise<GeminiResponse> {
  let res: Response
  try {
    res = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch {
    throw new FintechError(504, 'Gemini did not answer in time. Try again.', 'gemini_timeout')
  }
  const data = (await res.json().catch(() => null)) as GeminiResponse | null
  if (!res.ok || !data) {
    throw new FintechError(502, `Gemini returned an error${data?.error?.message ? `: ${data.error.message}` : ''}.`, 'gemini_error')
  }
  return data
}

/**
 * Runs one assistant: Gemini plans, the server executes only the declared tools, and the loop is capped.
 * On the last step the tools are withheld so the model must answer with what it has.
 */
export async function runAgent(input: {
  system: string
  task: string
  tools: AgentTool[]
  maxSteps?: number
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) throw new FintechError(503, 'Gemini is not configured: set GEMINI_API_KEY on the server.', 'not_configured')

  const maxSteps = input.maxSteps ?? 6
  const toolByName = new Map(input.tools.map((t) => [t.name, t]))
  const declarations = input.tools.map(({ name, description, parameters }) => ({ name, description, parameters }))
  const contents: Content[] = [{ role: 'user', parts: [{ text: input.task }] }]

  for (let step = 0; step < maxSteps; step++) {
    const withTools = declarations.length > 0 && step < maxSteps - 1
    const data = await callGemini(apiKey, {
      systemInstruction: { parts: [{ text: input.system }] },
      contents,
      ...(withTools ? { tools: [{ functionDeclarations: declarations }] } : {}),
    })

    const parts = data.candidates?.[0]?.content?.parts ?? []
    const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall!)
    if (calls.length === 0) {
      const reply = parts.map((p) => p.text ?? '').join('').trim()
      if (reply) return reply
      throw new FintechError(502, 'Gemini returned an empty answer.', 'gemini_error')
    }

    contents.push({ role: 'model', parts })
    const responses = await Promise.all(
      calls.map(async (call) => ({
        functionResponse: { name: call.name, response: { result: await runTool(toolByName.get(call.name), call.name, call.args ?? {}) } },
      })),
    )
    contents.push({ role: 'user', parts: responses })
  }

  throw new FintechError(502, 'The assistant ran out of steps before answering. Narrow the request.', 'step_limit')
}
