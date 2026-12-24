import { readJson, requireArenaUser, respond } from '@/lib/fintech/http'
import { ensureProfile, updateProfile, type ProfilePatch } from '@/lib/fintech/profiles'

export const dynamic = 'force-dynamic'

export async function GET() {
  return respond(async () => (await ensureProfile(await requireArenaUser())).profile)
}

export async function PATCH(request: Request) {
  return respond(async () => updateProfile(await requireArenaUser(), (await readJson(request)) as ProfilePatch))
}
