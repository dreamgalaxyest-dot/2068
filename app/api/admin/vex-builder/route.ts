import { EMPTY_PARAMETERS, cleanName, parseTask, requireSuperStaff, runAgent, type AgentTool } from '@/lib/alien-ai/agent'
import { listRepoPaths, openBuildPullRequest, readRepoFile } from '@/lib/alien-ai/github'
import { pool } from '@/lib/db'
import { readJson, respond } from '@/lib/fintech/http'
import { logAudit } from '@/lib/audit'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const HIDDEN_TABLES = ['session', 'account', 'verification']

async function inspectSchema() {
  const { rows } = await pool.query(
    `SELECT table_name, column_name, data_type, is_nullable
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name <> ALL($1::text[])
      ORDER BY table_name, ordinal_position`,
    [HIDDEN_TABLES],
  )
  return rows
}

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireSuperStaff()
    const body = await readJson(request)
    const task = parseTask(body)
    const name = cleanName(body.assistantName, 'Vex')
    const mode = body.mode === 'backend_architect' ? 'back-end architect (API routes, SQL, transactions)' : 'front-end studio (React, Tailwind, accessibility)'

    const tools: AgentTool[] = [
      { name: 'vex_scan_repo', description: 'List every file path in the repository.', parameters: EMPTY_PARAMETERS, run: listRepoPaths },
      {
        name: 'vex_read_file',
        description: 'Read one existing source file before changing or wiring it.',
        parameters: { type: 'OBJECT', properties: { file_path: { type: 'STRING' } }, required: ['file_path'] },
        run: (args) => readRepoFile(args.file_path),
      },
      { name: 'vex_inspect_neon_schema', description: 'List the live database tables and columns so code matches the schema.', parameters: EMPTY_PARAMETERS, run: inspectSchema },
      {
        name: 'vex_open_pull_request',
        description:
          'Write complete files to a new branch and open a DRAFT pull request. Never touches main. Only app/, components/, lib/ and hooks/ (.ts, .tsx, .css) are writable; money, auth, database and assistant code is protected.',
        parameters: {
          type: 'OBJECT',
          properties: {
            feature_slug: { type: 'STRING' },
            pr_title: { type: 'STRING' },
            summary: { type: 'STRING' },
            files: {
              type: 'ARRAY',
              items: { type: 'OBJECT', properties: { path: { type: 'STRING' }, content: { type: 'STRING' } }, required: ['path', 'content'] },
            },
          },
          required: ['feature_slug', 'pr_title', 'summary', 'files'],
        },
        run: async (args) => {
          const result = await openBuildPullRequest({
            featureSlug: args.feature_slug,
            title: args.pr_title,
            summary: args.summary,
            files: args.files,
            requestedBy: user.email,
          })
          await logAudit(user, 'alien-ai.vex.pull_request', { status: result.status, ...(result.status === 'PR_CREATED' ? { pr: result.prNumber } : {}) })
          return result
        },
      },
    ]

    const system = [
      `You are ${name}, builder under Alien AI at DreamGalaxyEst, working as the ${mode}.`,
      'Before writing code, call vex_scan_repo, vex_read_file on the files you will touch, and vex_inspect_neon_schema so you follow the real structure and never duplicate a file.',
      'Write complete, production-ready TypeScript for Next.js App Router with no placeholders. Match the existing code style.',
      'Ship only through vex_open_pull_request. If it reports a blocked or protected path, say so plainly and propose a human-reviewed alternative instead of retrying around the rule.',
      'All wagering uses CloutBucks only; never write cash-wager or cash-prize copy.',
      'Report the pull request link and the list of files at the end.',
    ].join('\n')

    const reply = await runAgent({ system, task, tools, maxSteps: 10 })
    return { assistant: name, reply }
  })
}
