import { dispatchBroadcast } from '@/lib/alien-ai/social'
import { cleanName, requireSuperStaff } from '@/lib/alien-ai/agent'
import { logAudit } from '@/lib/audit'
import { readJson, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

/** Posts founder-written copy to the company channels. Super staff only, and every broadcast is audited. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireSuperStaff()
    const body = await readJson(request)
    const results = await dispatchBroadcast({
      platforms: body.platforms,
      caption: body.caption,
      shareUrl: body.shareUrl,
      dispatchedBy: cleanName(body.commanderName, 'Alien AI', 40),
    })
    await logAudit(user, 'alien-ai.broadcast', { results })
    return { ok: true, results }
  })
}
