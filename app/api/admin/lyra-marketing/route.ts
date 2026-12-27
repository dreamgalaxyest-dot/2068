import { EMPTY_PARAMETERS, cleanName, flag, parseTask, requireSuperStaff, runAgent, type AgentTool } from '@/lib/alien-ai/agent'
import { SITE_ORIGIN, SOCIAL_PLATFORMS, dispatchBroadcast } from '@/lib/alien-ai/social'
import { logAudit } from '@/lib/audit'
import { pool } from '@/lib/db'
import { readJson, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function fetchPromoAndStars() {
  const [promo, stars] = await Promise.all([
    pool.query(
      `SELECT match_id, ticket_code, game_title, match_type, scheduled_date, wager_cb, promo_share_slug,
              player1_gamertag, player1_tier, player1_sr, player1_odds_tag,
              player2_gamertag, player2_tier, player2_sr, player2_odds_tag
         FROM match_tickets_view
        WHERE is_promoted = TRUE AND db_status = 'locked'
        ORDER BY scheduled_date DESC
        LIMIT 15`,
    ),
    pool.query(`SELECT username AS gamertag, hometown, rank_tier, skill_rating FROM user_profiles ORDER BY skill_rating DESC LIMIT 10`),
  ])
  return {
    promoted_matches: promo.rows.map((m) => ({
      ...m,
      direct_backing_url: `${SITE_ORIGIN}/matches/${encodeURIComponent(m.match_id)}${m.promo_share_slug ? `?ref=${encodeURIComponent(m.promo_share_slug)}` : ''}`,
    })),
    top_players: stars.rows,
  }
}

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireSuperStaff()
    const body = await readJson(request)
    const task = parseTask(body)
    const name = cleanName(body.assistantName, 'Lyra')
    // Publishing is public and cannot be undone, so drafting is the default and posting needs the founder's switch.
    const allowPublish = flag(body, 'allowPublish')

    const tools: AgentTool[] = [
      {
        name: 'lyra_fetch_promo_and_stars',
        description: 'Live promoted matches (with direct-backing links) and the top-rated players.',
        parameters: EMPTY_PARAMETERS,
        run: fetchPromoAndStars,
      },
    ]

    if (allowPublish) {
      tools.push({
        name: 'lyra_publish_campaign',
        description: 'Post the campaign to the chosen channels through their webhooks. Public and irreversible.',
        parameters: {
          type: 'OBJECT',
          properties: {
            channels: { type: 'ARRAY', items: { type: 'STRING' }, description: SOCIAL_PLATFORMS.join(', ') },
            caption: { type: 'STRING' },
            capcut_script: { type: 'STRING' },
            share_url: { type: 'STRING', description: `A link on ${SITE_ORIGIN}` },
          },
          required: ['channels', 'caption'],
        },
        run: async (args) => {
          const results = await dispatchBroadcast({
            platforms: args.channels,
            caption: args.caption,
            capcutScript: args.capcut_script,
            shareUrl: args.share_url,
            dispatchedBy: name,
          })
          await logAudit(user, 'alien-ai.lyra.publish', { results })
          return results
        },
      })
    }

    const system = [
      `You are ${name}, growth and social director under Alien AI for DreamGalaxyEst (${SITE_ORIGIN}).`,
      `Channels: ${SOCIAL_PLATFORMS.join(', ')}. CapCut means beat-synced 9:16 scripts with hook text and B-roll cues.`,
      'Call lyra_fetch_promo_and_stars first so posts use real promoted matches, real gamertags, the FAVORITE or UNDERDOG tag and the direct-backing link. Never invent matches or players.',
      'Only CloutBucks (CB), Bragging Rights and the $10 weekly Match Promote spotlight may be mentioned. Never promote cash gambling or cash prizes.',
      allowPublish
        ? 'Publishing is ENABLED. Post only what the instruction asks for, and report each channel result exactly as returned, including channels that were not sent.'
        : 'Publishing is DISABLED. Write the finished copy as a draft for the founder to review and say it has not been posted.',
    ].join('\n')

    const reply = await runAgent({ system, task, tools, maxSteps: 6 })
    return { assistant: name, reply, publishEnabled: allowPublish }
  })
}
