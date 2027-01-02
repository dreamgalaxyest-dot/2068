import 'server-only'
import { pool } from '@/lib/db'
import { isStoreConfigured, store } from '@/lib/db/doc-store'
import { parseBroadcastSource, parseStreamUrl, type StreamSource } from '@/lib/stream-embed'

export type WatchPlatform = 'twitch' | 'kick'
export type WatchTarget = { platform: WatchPlatform; channel: string; dgeHandle: string | null; displayName: string | null }

const isWatchPlatform = (value: unknown): value is WatchPlatform => value === 'twitch' || value === 'kick'
const channelOf = (platform: string, raw: string): string | null => {
  const parsed = parseBroadcastSource(platform, raw)
  return 'source' in parsed && isWatchPlatform(parsed.source.platform) ? parsed.source.externalId : null
}

/**
 * Finds the DGE user id for a public username. Checks the unique usernames claim first, then the SQL
 * profile username, so a profile created either way still resolves.
 */
export async function resolveDgeUser(handle: string): Promise<string | null> {
  const key = handle.trim().replace(/^@/, '').toLowerCase()
  if (!/^[a-z0-9_]{3,20}$/.test(key)) return null
  try {
    if (isStoreConfigured()) {
      const claim = (await store().collection('usernames').doc(key).get()).data()
      if (typeof claim?.userId === 'string') return claim.userId
    }
  } catch (error) {
    console.error('[watch] username claim lookup failed', error)
  }
  try {
    const { rows } = await pool.query<{ user_id: string }>(
      'select user_id from user_profiles where lower(username) = $1 limit 1',
      [key],
    )
    return rows[0]?.user_id ?? null
  } catch (error) {
    console.error('[watch] profile username lookup failed', error)
    return null
  }
}

type Candidate = { platform: WatchPlatform; channel: string; live: boolean }

async function channelsForUser(userId: string): Promise<Candidate[]> {
  const out: Candidate[] = []
  const add = (platform: WatchPlatform, raw: string | null | undefined, live: boolean) => {
    if (!raw) return
    const channel = channelOf(platform, raw)
    if (!channel) return
    if (out.some((c) => c.platform === platform && c.channel.toLowerCase() === channel.toLowerCase())) return
    out.push({ platform, channel, live })
  }

  // 1. Most recent announced Twitch/Kick stream (Go Live Studio external source), live ones first.
  try {
    const { rows } = await pool.query<{ url: string; status: string }>(
      `select external_stream_url as url, status
         from live_streams
        where broadcaster_id = $1 and stream_mode in ('external', 'game_share') and external_stream_url is not null
        order by (status = 'live') desc, created_at desc
        limit 8`,
      [userId],
    )
    for (const row of rows) {
      const parsed = parseStreamUrl(row.url)
      if ('error' in parsed) continue
      const source: StreamSource = parsed.source
      if (isWatchPlatform(source.platform) && source.kind === 'channel') {
        add(source.platform, source.externalId, row.status === 'live')
      }
    }
  } catch (error) {
    console.error('[watch] external stream lookup failed', error)
  }

  // 2. Twitch channel saved on the DGE profile.
  try {
    if (isStoreConfigured()) {
      const doc = (await store().collection('users').doc(userId).get()).data()
      if (typeof doc?.twitch === 'string' && doc.twitch.trim()) add('twitch', doc.twitch, false)
    }
  } catch (error) {
    console.error('[watch] profile channel lookup failed', error)
  }
  return out
}

/**
 * Resolves a /watch/[username] segment:
 * 1. If it is a DGE username with a linked Twitch/Kick channel, use that channel.
 * 2. Otherwise treat the segment itself as a channel name for the selected platform.
 * A ?platform=twitch|kick filter picks that platform when the user has more than one.
 */
export async function resolveWatchTarget(segment: string, platformParam?: string): Promise<WatchTarget | null> {
  const decoded = segment.trim().replace(/^@/, '')
  if (!decoded) return null
  const hint: WatchPlatform | null = isWatchPlatform(platformParam) ? platformParam : null

  const userId = await resolveDgeUser(decoded)
  if (userId) {
    let displayName: string | null = null
    let handle: string | null = null
    try {
      if (isStoreConfigured()) {
        const doc = (await store().collection('users').doc(userId).get()).data()
        displayName = typeof doc?.displayName === 'string' && doc.displayName.trim() ? doc.displayName.trim() : null
        handle = typeof doc?.tag === 'string' && doc.tag.trim() ? doc.tag.trim() : null
      }
    } catch {
      // name is optional
    }
    const candidates = await channelsForUser(userId)
    const chosen = (hint ? candidates.find((c) => c.platform === hint) : null) ?? candidates[0] ?? null
    if (chosen) {
      return { platform: chosen.platform, channel: chosen.channel, dgeHandle: handle ?? decoded, displayName: displayName ?? handle }
    }
  }

  // Not a linked DGE creator (or no channel on file): treat the segment as a channel name.
  const platform: WatchPlatform = hint ?? 'twitch'
  const channel = channelOf(platform, decoded)
  if (!channel) return null
  return { platform, channel, dgeHandle: userId ? decoded : null, displayName: userId ? decoded : null }
}
