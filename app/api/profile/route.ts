import { getOrCreateProfile, saveProfile, validateProfileInput, type Profile } from '@/lib/profiles'
import { HttpError, errorResponse, requireUser } from '@/lib/session'

export const dynamic = 'force-dynamic'

function clientProfile(profile: Profile, email?: string) {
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

/** Full saved profile for the signed-in player. */
export async function GET() {
  try {
    const user = await requireUser()
    const profile = await getOrCreateProfile(user)
    return Response.json(
      { ok: true, profile: clientProfile(profile, user.email), ...clientProfile(profile, user.email) },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    return errorResponse(error)
  }
}

async function update(request: Request) {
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
      mainGame: pick(current.mainGame, 'mainGame', 'main_game', 'mainGame'),
      bio: pick(current.bio, 'bio'),
      city: pick(current.city, 'city'),
      state: pick(current.state, 'state'),
      twitch: pick(current.twitch, 'twitch', 'twitch_username', 'twitchUsername'),
      youtube: pick(current.youtube, 'youtube', 'youtube_url', 'youtubeUrl'),
      avatar: pick(current.avatar, 'avatar', 'avatar_url', 'avatarUrl'),
    })
    await saveProfile(user, input)
    const saved = await getOrCreateProfile(user)
    const record = clientProfile(saved, user.email)
    return Response.json({ ok: true, profile: record, ...record }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return errorResponse(error)
  }
}

/** Saves every profile field: city, state, region, main game, Twitch, YouTube URL and bio. */
export async function PATCH(request: Request) {
  return update(request)
}

export async function POST(request: Request) {
  return update(request)
}

export async function PUT(request: Request) {
  return update(request)
}
