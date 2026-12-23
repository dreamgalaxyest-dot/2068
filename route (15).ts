import { getSquad, inviteToSquad, respondToSquadInvite } from '@/lib/arena/squads'
import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ squadId: string }> }

export async function GET(_request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const squad = await getSquad((await params).squadId, user.id)
    if (!squad) throw new FintechError(404, 'Squad not found.', 'squad_not_found')
    return squad
  })
}

/** Leader invites a member: `{ action: "invite", username, platform, gamertag }`. */
export async function POST(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    return inviteToSquad(user, (await params).squadId, {
      username: body.username,
      platform: body.platform,
      gamertag: body.gamertag,
    })
  })
}

/** Invited member answers: `{ approve: true | false }`. A squad activates once everyone approves. */
export async function PATCH(request: Request, { params }: Ctx) {
  return respond(async () => {
    const user = await requireArenaUser()
    const body = await readJson(request)
    if (typeof body.approve !== 'boolean') throw new FintechError(400, 'Send approve as true or false.', 'invalid_input')
    return respondToSquadInvite(user, (await params).squadId, body.approve)
  })
}
