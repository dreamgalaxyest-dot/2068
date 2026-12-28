import { checkUsername, getOrCreateProfile, saveProfile, validateProfileInput } from '@/lib/profiles'
import { HttpError, errorResponse, requireUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

function fullProfile(profile: Awaited<ReturnType<typeof getOrCreateProfile>>, email?: string) {
  const hometown = [profile.city, profile.state].filter(Boolean).join(', ')
  return {
    ...profile,
    hometown,
    main_game: profile.mainGame,
    twitch_username: profile.twitch,
    youtube_url: profile.youtube,
    email,
  }
}

function str(body: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    if (typeof body[key] === 'string') return body[key] as string
  }
  return undefined
}

export async function GET(request: Request) {
  try {
    const user = await requireUser()
    const candidate = new URL(request.url).searchParams.get('checkTag')
    if (candidate !== null) {
      return Response.json(await checkUsername(candidate, user.id), { headers: { 'Cache-Control': 'no-store' } })
    }
    const profile = await getOrCreateProfile(user)
    const record = fullProfile(profile, user.email)
    return Response.json({ ok: true, profile: record, ...record }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return errorResponse(error)
  }
}

/** Saves every profile field and returns the updated record. Omitted fields keep their stored value. */
export async function PATCH(request: Request) {
  try {
    const user = await requireUser()
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) throw new HttpError(400, 'Invalid request.')
    const current = await getOrCreateProfile(user)
    const pick = (fallback: string, ...keys: string[]) => str(body, ...keys) ?? fallback
    const input = validateProfileInput({
      tag: pick(current.tag, 'tag'),
      displayName: pick(current.displayName, 'displayName', 'display_name'),
      region: pick(current.region, 'region'),
      mainGame: pick(current.mainGame, 'mainGame', 'main_game'),
      bio: pick(current.bio, 'bio'),
      city: pick(current.city, 'city'),
      state: pick(current.state, 'state'),
      twitch: pick(current.twitch, 'twitch', 'twitch_username', 'twitchUsername'),
      youtube: pick(current.youtube, 'youtube', 'youtube_url', 'youtubeUrl'),
      avatar: pick(current.avatar, 'avatar', 'avatar_url', 'avatarUrl'),
    })
    await saveProfile(user, input)
    const saved = await getOrCreateProfile(user)
    const record = fullProfile(saved, user.email)
    return Response.json({ ok: true, profile: record, ...record }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return errorResponse(error)
  }
}
