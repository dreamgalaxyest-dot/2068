import 'server-only'
import { generateText, isStepCount, jsonSchema, tool, type ModelMessage, type ToolSet } from 'ai'
import { FintechError } from '@/lib/fintech/errors'
import { requireStaffRole } from '@/lib/roles'
import { getSessionUser, type SessionUser } from '@/lib/session'

/** Plain `provider/model` id served through the Vercel AI Gateway, so no provider API key is needed. */
export const ALIEN_AI_MODEL = process.env.ALIEN_AI_MODEL?.trim() || 'google/gemini-3.5-flash'
const REQUEST_TIMEOUT_MS = 90_000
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

export const EMPTY_PARAMETERS = { type: 'OBJECT', properties: {} }

/** Tool parameters are written with upper-case type names; JSON Schema needs them lower-case. */
function toJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toJsonSchema)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, key === 'type' && typeof v === 'string' ? v.toLowerCase() : toJsonSchema(v)]),
    )
  }
  return value
}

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

function toToolSet(tools: AgentTool[]): ToolSet {
  return Object.fromEntries(
    tools.map((t) => [
      t.name,
      tool({
        description: t.description,
        inputSchema: jsonSchema<Record<string, unknown>>(toJsonSchema(t.parameters) as Parameters<typeof jsonSchema>[0]),
        execute: (args) => runTool(t, t.name, args ?? {}),
      }),
    ]),
  )
}

function gatewayFailure(error: unknown): never {
  if (error instanceof FintechError) throw error
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    throw new FintechError(504, 'The assistant did not answer in time. Try again.', 'ai_timeout')
  }
  console.error('[alien-ai] model call failed', error)
  throw new FintechError(502, 'The AI model could not be reached. Try again in a moment.', 'ai_error')
}

/**
 * Runs one assistant through the AI Gateway: the model plans, the server executes only the declared tools,
 * and the loop is capped. If the step limit is hit mid-investigation, one last tool-free call forces an answer.
 */
export async function runAgent(input: {
  system: string
  task: string
  tools: AgentTool[]
  maxSteps?: number
}): Promise<string> {
  const maxSteps = input.maxSteps ?? 6
  const messages: ModelMessage[] = [{ role: 'user', content: input.task }]
  const hasTools = input.tools.length > 0

  try {
    const result = await generateText({
      model: ALIEN_AI_MODEL,
      system: input.system,
      messages,
      ...(hasTools ? { tools: toToolSet(input.tools), stopWhen: isStepCount(maxSteps) } : {}),
      abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const reply = result.text.trim()
    if (reply) return reply

    // The step cap ended on a tool result; give the model what it gathered and ask for the answer.
    const final = await generateText({
      model: ALIEN_AI_MODEL,
      system: input.system,
      messages: [...messages, ...result.response.messages, { role: 'user', content: 'Answer now using only what the tools returned.' }],
      abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const finalReply = final.text.trim()
    if (finalReply) return finalReply
    throw new FintechError(502, 'The assistant returned an empty answer.', 'ai_error')
  } catch (error) {
    gatewayFailure(error)
  }
}

export type ChatTurn = { role: 'user' | 'assistant'; content: string }

/** Plain multi-turn chat for Alien AI herself, optionally with the founder's camera frame on the last user turn. */
export async function runChat(input: {
  system: string
  messages: ChatTurn[]
  frame?: { mime: string; data: string } | null
}): Promise<string> {
  const lastUser = input.messages.map((m) => m.role).lastIndexOf('user')
  const messages: ModelMessage[] = input.messages.map((m, i) =>
    m.role === 'assistant'
      ? { role: 'assistant', content: m.content }
      : {
          role: 'user',
          content:
            input.frame && i === lastUser
              ? [
                  { type: 'text', text: m.content },
                  { type: 'image', image: input.frame.data, mediaType: input.frame.mime },
                ]
              : m.content,
        },
  )

  try {
    const result = await generateText({
      model: ALIEN_AI_MODEL,
      system: input.system,
      messages,
      abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const reply = result.text.trim()
    if (!reply) throw new FintechError(502, 'Alien AI returned an empty answer.', 'ai_error')
    return reply
  } catch (error) {
    gatewayFailure(error)
  }
}
