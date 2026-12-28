import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import { requireStaffRole } from '@/lib/roles'
import { getScheduledMatch, type ScheduledMatch } from '@/lib/scheduled-matches'
import { HttpError, type SessionUser } from '@/lib/session'
import { logAudit } from '@/lib/audit'
import { PLATFORM_LABELS, isValidSource, parseBroadcastSource, type StreamSource } from '@/lib/stream-embed'

const ID = /^[A-Za-z0-9]{1,64}$/
const doc = () => store().collection('config').doc('broadcast')

/** The match pinned to the Main Broadcast hero, or null when none is pinned or it can no longer be shown. */
export async function getFeaturedMatch(): Promise<ScheduledMatch | null> {
  if (!isStoreConfigured()) return null
  const matchId = (await doc().get()).data()?.matchId
  if (typeof matchId !== 'string') return null
  const match = await getScheduledMatch(matchId)
  return match && match.stream && match.status !== 'complete' ? match : null
}

export async function featureMatch(actor: SessionUser, matchId: string): Promise<void> {
  await requireStaffRole(actor, 'broadcast')
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
  if (!ID.test(matchId)) throw new HttpError(400, 'Invalid match.')
  const match = await getScheduledMatch(matchId)
  if (!match) throw new HttpError(404, 'Match not found.')
  if (!match.stream) throw new HttpError(400, 'This match has no stream to feature.')
  if (match.status === 'complete') throw new HttpError(400, 'A finished match cannot be featured.')
  await doc().set({ matchId, featuredBy: actor.id, featuredAt: new Date() })
  await logAudit(actor, 'broadcast.feature', { matchId })
}

export async function clearFeatured(actor: SessionUser): Promise<void> {
  await requireStaffRole(actor, 'broadcast')
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
  await doc().delete()
  await logAudit(actor, 'broadcast.clear')
}

// --- Go Live Studio external sources -------------------------------------------------------------

const YOUTUBE_HANDLE = /^[A-Za-z0-9_.-]{3,60}$/
const YOUTUBE_CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/
const HANDLE_TTL_MS = 10 * 60 * 1000
const handleCache = new Map<string, { id: string; at: number }>()

/**
 * YouTube @handles cannot be embedded directly; the embed needs the channel id. Read the public channel page
 * once and cache the id. Any failure returns null so the caller can ask for a /channel/UC… or /live/ link.
 */
export async function resolveYouTubeHandle(handle: string): Promise<string | null> {
  if (!YOUTUBE_HANDLE.test(handle)) return null
  const key = handle.toLowerCase()
  const cached = handleCache.get(key)
  if (cached && Date.now() - cached.at < HANDLE_TTL_MS) return cached.id
  try {
    const res = await fetch(`https://www.youtube.com/@${encodeURIComponent(handle)}`, {
      headers: { 'accept-language': 'en-US,en;q=0.9', 'user-agent': 'Mozilla/5.0 (compatible; DreamGalaxyEST/1.0)' },
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    })
    if (!res.ok) return null
    const html = await res.text()
    const match = html.match(/"channelId":"(UC[A-Za-z0-9_-]{22})"/) ?? html.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/)
    const id = match?.[1]
    if (!id || !YOUTUBE_CHANNEL_ID.test(id)) return null
    handleCache.set(key, { id, at: Date.now() })
    return id
  } catch {
    return null
  }
}

/** Validates a studio card's platform + channel/link input into a safe, embeddable stream source. */
export async function resolveBroadcastSource(
  platformInput: unknown,
  channelInput: unknown,
): Promise<{ source: StreamSource; platformLabel: string }> {
  let platform = typeof platformInput === 'string' ? platformInput.trim().toLowerCase() : ''
  const raw = typeof channelInput === 'string' ? channelInput : ''
  if (!platform && raw.trim()) {
    // Older callers only sent a link: infer the platform from it, defaulting to Twitch for a bare channel.
    const value = raw.trim()
    if (/kick\.com/i.test(value)) platform = 'kick'
    else if (/youtube\.com|youtu\.be/i.test(value) || value.startsWith('@')) platform = 'youtube'
    else platform = 'twitch'
  }
  if (!['twitch', 'youtube', 'kick'].includes(platform)) {
    throw new HttpError(400, 'Choose Twitch, YouTube or Kick.')
  }
  const parsed = parseBroadcastSource(platform, raw)
  if ('error' in parsed) throw new HttpError(400, parsed.error)
  if ('youtubeHandle' in parsed) {
    const id = await resolveYouTubeHandle(parsed.youtubeHandle)
    if (!id) {
      throw new HttpError(
        400,
        `Could not find the YouTube channel @${parsed.youtubeHandle}. Paste your youtube.com/channel/UC… or /live/ link instead.`,
      )
    }
    const source: StreamSource = { platform: 'youtube', kind: 'channel', externalId: id }
    if (!isValidSource(source)) throw new HttpError(400, 'That YouTube channel could not be read.')
    return { source, platformLabel: PLATFORM_LABELS.youtube }
  }
  if (!isValidSource(parsed.source)) throw new HttpError(400, 'That stream link could not be read.')
  return { source: parsed.source, platformLabel: PLATFORM_LABELS[parsed.source.platform] }
}
