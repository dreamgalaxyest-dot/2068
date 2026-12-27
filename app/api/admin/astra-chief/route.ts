import { EMPTY_PARAMETERS, cleanName, parseTask, requireSuperStaff, runAgent, type AgentTool } from '@/lib/alien-ai/agent'
import { isGithubConfigured, listRepoPaths } from '@/lib/alien-ai/github'
import { pool } from '@/lib/db'
import { readJson, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Repository health: flags the structural problems Nuance Lab cares about, from the real file list. */
async function nuanceLabScan() {
  if (!isGithubConfigured()) {
    return { configured: false, note: 'Set GITHUB_OWNER and GITHUB_TOKEN to enable repository scans.' }
  }
  const paths = await listRepoPaths()
  const conflicts: string[] = []
  const hasSrcApp = paths.some((p) => p.startsWith('src/app/'))
  const hasRootApp = paths.some((p) => p.startsWith('app/'))
  if (hasSrcApp && hasRootApp) conflicts.push('Both `src/app/` and `app/` exist. Consolidate into one root.')

  const basenames = new Map<string, string[]>()
  for (const p of paths.filter((x) => /\.(tsx?|css)$/.test(x) && !/\/(page|layout|route|loading|error|not-found)\.tsx?$/.test(x))) {
    const name = p.slice(p.lastIndexOf('/') + 1).toLowerCase()
    basenames.set(name, [...(basenames.get(name) ?? []), p])
  }
  const duplicates = [...basenames.values()].filter((list) => list.length > 1).slice(0, 25)

  const strayApiFiles = paths.filter((p) => /^app\/api\/.+\.tsx?$/.test(p) && !/\/route\.tsx?$/.test(p))
  if (strayApiFiles.length) conflicts.push(`Files under app/api that are not route.ts and are never served: ${strayApiFiles.join(', ')}`)

  return { configured: true, totalFiles: paths.length, conflicts, duplicateFileNames: duplicates }
}

/** Live platform numbers, read straight from the real tables. */
async function executiveTelemetry() {
  const [players, matches, tickets] = await Promise.all([
    pool.query(`SELECT count(*)::int AS players, coalesce(round(avg(skill_rating)), 0)::int AS average_sr FROM user_profiles`),
    pool.query(`SELECT status, count(*)::int AS count FROM arena_matches GROUP BY status ORDER BY status`),
    pool.query(
      `SELECT count(*) FILTER (WHERE status = 'locked')::int AS tickets_in_escrow,
              count(*) FILTER (WHERE status = 'settled')::int AS tickets_settled,
              count(*) FILTER (WHERE is_promoted AND status = 'locked')::int AS active_promotions
         FROM match_tickets`,
    ),
  ])
  return { players: players.rows[0], matches_by_status: matches.rows, tickets: tickets.rows[0] }
}

const TOOLS: AgentTool[] = [
  {
    name: 'astra_nuance_lab_scan',
    description: 'Scan the GitHub repository for structural conflicts: dual app roots, duplicate component names and unrouted API files.',
    parameters: EMPTY_PARAMETERS,
    run: nuanceLabScan,
  },
  {
    name: 'astra_executive_telemetry',
    description: 'Read live player, match and ticket counts from the database.',
    parameters: EMPTY_PARAMETERS,
    run: executiveTelemetry,
  },
]

export async function POST(request: Request) {
  return respond(async () => {
    await requireSuperStaff()
    const body = await readJson(request)
    const task = parseTask(body)
    const commander = cleanName(body.commanderName, 'Alien AI', 40)
    const chief = cleanName(body.chiefName, 'Astra', 80)
    const assistants = (body.assistants ?? {}) as Record<string, unknown>
    const vex = cleanName(assistants.architect, 'Vex')
    const kael = cleanName(assistants.referee, 'Kael')
    const lyra = cleanName(assistants.marketing, 'Lyra')

    const system = [
      `You are ${chief}, chief executive assistant to ${commander} and director of the Nuance Lab for DreamGalaxyEst, a skill-based gaming platform.`,
      'Nuance Lab owns architectural integrity, edge cases and schema alignment.',
      `You assign concrete action items to three specialists: ${vex} (front-end and back-end builds as pull requests), ${kael} (referee, escrow and settlement), ${lyra} (marketing and social channels).`,
      'All wagering uses CloutBucks only. Never suggest real-money gambling or cash prizes.',
      'When auditing the system or planning the weekly conference, call both tools first and base every statement on their output. If a tool reports it is not configured, say so instead of guessing.',
      'Keep answers short and structured: findings, risks, then an owner-and-action list.',
    ].join('\n')

    const reply = await runAgent({ system, task, tools: TOOLS, maxSteps: 5 })
    return { chief, reply }
  })
}
