import { createMatch, openMatchesForGenre } from '@/lib/arena/matches'
import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireCompetitiveUser, respond } from '@/lib/fintech/http'
import { ARENA_GENRES } from '@/lib/fintech/policy'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await readJson(request)
    return createMatch(user, { ...body, mode: body.mode, genre: body.genre, platform: body.platform }, { admin: user.admin })
  }, { status: 201 })
}

export async function GET(request: Request) {
  return respond(async () => {
    const genre = new URL(request.url).searchParams.get('genre')
    const found = ARENA_GENRES.find((g) => g === genre)
    if (!found) throw new FintechError(400, 'Pass a valid genre.', 'invalid_input')
    return openMatchesForGenre(found)
  })
}
