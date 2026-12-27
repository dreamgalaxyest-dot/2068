import { EMPTY_PARAMETERS, cleanName, flag, parseTask, requireSuperStaff, runAgent, type AgentTool } from '@/lib/alien-ai/agent'
import { logAudit } from '@/lib/audit'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { readJson, respond } from '@/lib/fintech/http'
import { forceSettle } from '@/lib/fintech/settlement'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TICKET_STATUSES = ['locked', 'settled', 'refunded'] as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function auditTickets(args: Record<string, unknown>) {
  const status = TICKET_STATUSES.find((s) => s === args.status_filter) ?? 'locked'
  const { rows } = await pool.query(
    `SELECT match_id, ticket_code, game_title, wager_cb, db_status AS status, scheduled_date, created_at,
            player1_gamertag, player1_sr, player1_odds_tag, player2_gamertag, player2_sr, player2_odds_tag
       FROM match_tickets_view
      WHERE db_status = $1
      ORDER BY created_at DESC
      LIMIT 30`,
    [status],
  )
  return rows
}

async function auditEconomy() {
  const [wallets, ledger] = await Promise.all([
    pool.query(
      `SELECT p.username, w.cloutbucks_balance, w.escrow_locked_balance
         FROM wallets w JOIN user_profiles p ON p.user_id = w.user_id
        ORDER BY w.cloutbucks_balance + w.escrow_locked_balance DESC
        LIMIT 25`,
    ),
    pool.query(
      `SELECT p.username, l.kind, l.delta, l.match_id, l.created_at
         FROM cloutbucks_ledger l JOIN user_profiles p ON p.user_id = l.user_id
        WHERE l.kind IN ('gift_sent', 'gift_received')
        ORDER BY l.id DESC
        LIMIT 20`,
    ),
  ])
  return { top_wallets: wallets.rows, recent_gifts: ledger.rows }
}

async function auditPlaques() {
  const { rows } = await pool.query(`SELECT gamertag, plaque_key, awarded_at FROM trophy_plaque_inductees ORDER BY awarded_at DESC LIMIT 50`)
  return rows
}

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireSuperStaff()
    const body = await readJson(request)
    const task = parseTask(body)
    const name = cleanName(body.assistantName, 'Kael')
    // Settlement moves money, so the model only gets that tool when the founder switched it on for this request.
    const allowSettlement = flag(body, 'allowSettlement')

    const tools: AgentTool[] = [
      {
        name: 'kael_audit_tickets',
        description: 'List match tickets by status: locked (in escrow), settled or refunded.',
        parameters: { type: 'OBJECT', properties: { status_filter: { type: 'STRING', description: 'locked, settled or refunded' } } },
        run: auditTickets,
      },
      { name: 'kael_audit_economy', description: 'Top CloutBucks and escrow balances plus recent gifts.', parameters: EMPTY_PARAMETERS, run: auditEconomy },
      { name: 'kael_audit_plaques', description: 'Players who earned Silver Nova (300 wins) or Supernova Gold (500 wins) plaques.', parameters: EMPTY_PARAMETERS, run: auditPlaques },
    ]

    if (allowSettlement) {
      tools.push({
        name: 'kael_settle_match',
        description: 'Settle one arena match in favour of side A or B. Releases escrow, pays out and updates ratings. Irreversible.',
        parameters: {
          type: 'OBJECT',
          properties: { match_id: { type: 'STRING', description: 'Arena match UUID' }, winner_side: { type: 'STRING', description: 'A or B' } },
          required: ['match_id', 'winner_side'],
        },
        run: async (args) => {
          const matchId = typeof args.match_id === 'string' ? args.match_id.trim() : ''
          if (!UUID.test(matchId)) throw new FintechError(400, 'match_id must be a match UUID.', 'invalid_input')
          if (args.winner_side !== 'A' && args.winner_side !== 'B') throw new FintechError(400, 'winner_side must be A or B.', 'invalid_input')
          await forceSettle(matchId, { winnerSide: args.winner_side, settledBy: `alien-ai:${user.id}` })
          await logAudit(user, 'alien-ai.kael.settle', { matchId, winnerSide: args.winner_side })
          return { settled: true, matchId, winnerSide: args.winner_side }
        },
      })
    }

    const system = [
      `You are ${name}, galactic referee and escrow guard under Alien AI at DreamGalaxyEst. All wagers are CloutBucks; there is no cash.`,
      'Audit with the tools and base every statement on their output. Flag stuck escrow, oddly large balances or gifts, and anything that looks like abuse.',
      allowSettlement
        ? 'Settlement is ENABLED for this request. Settle a match only when the instruction names the exact match id and the winning side. If either is missing or ambiguous, ask instead. Never settle more than the matches named.'
        : 'Settlement is DISABLED for this request. If asked to settle, explain that the founder must switch settlement on first.',
    ].join('\n')

    const reply = await runAgent({ system, task, tools, maxSteps: 6 })
    return { assistant: name, reply, settlementEnabled: allowSettlement }
  })
}
