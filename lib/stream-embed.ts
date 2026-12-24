/** Stream URL parsing and embed helpers. Safe on client and server. */
export type StreamPlatform = 'twitch' | 'youtube' | 'kick' | 'tiktok'
export type StreamKind = 'live' | 'vod' | 'channel'

export const STREAM_PLATFORMS: readonly StreamPlatform[] = ['twitch', 'youtube', 'kick', 'tiktok']

export const PLATFORM_LABELS: Record<StreamPlatform, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
  tiktok: 'TikTok',
}

export type StreamSource = {
  platform: StreamPlatform
  kind: StreamKind
  externalId: string
  embedUrl: string
  watchUrl: string
}

export function isValidSource(source: { platform?: unknown; kind?: unknown; externalId?: unknown }): source is { platform: StreamPlatform; kind: StreamKind; externalId: string } {
  return (
    typeof source.platform === 'string' &&
    (STREAM_PLATFORMS as readonly string[]).includes(source.platform) &&
    (source.kind === 'live' || source.kind === 'vod' || source.kind === 'channel') &&
    typeof source.externalId === 'string' &&
    source.externalId.length > 0 &&
    source.externalId.length <= 128
  )
}

function trustedHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`)
}

export function parseStreamUrl(input: string): { source: StreamSource } | { error: string } {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return { error: 'Enter a full stream URL (https://…).' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'Stream links must be http(s).' }
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const segments = url.pathname.split('/').filter(Boolean)

  if (trustedHost(host, 'twitch.tv')) {
    if (segments[0] === 'videos' && segments[1]) {
      const id = segments[1].replace(/\D/g, '')
      if (!/^\d+$/.test(id)) return { error: 'That Twitch VOD link is not valid.' }
      return { source: { platform: 'twitch', kind: 'vod', externalId: id, embedUrl: `https://player.twitch.tv/?video=${id}&parent=localhost&autoplay=false`, watchUrl: `https://www.twitch.tv/videos/${id}` } }
    }
    if (segments[0]) {
      const channel = segments[0].replace(/[^A-Za-z0-9_]/g, '').toLowerCase()
      if (!channel) return { error: 'That Twitch channel link is not valid.' }
      return { source: { platform: 'twitch', kind: 'channel', externalId: channel, embedUrl: `https://player.twitch.tv/?channel=${channel}&parent=localhost&autoplay=false`, watchUrl: `https://www.twitch.tv/${channel}` } }
    }
    return { error: 'Paste a Twitch channel or VOD link.' }
  }

  if (trustedHost(host, 'youtube.com') || host === 'youtu.be') {
    const id = host === 'youtu.be' ? segments[0] : url.searchParams.get('v') || (segments[0] === 'shorts' || segments[0] === 'live' || segments[0] === 'embed' ? segments[1] : segments[0] === 'watch' ? url.searchParams.get('v') : null)
    if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) return { error: 'Paste a YouTube video, live or channel link.' }
    return { source: { platform: 'youtube', kind: 'vod', externalId: id, embedUrl: `https://www.youtube.com/embed/${id}`, watchUrl: `https://www.youtube.com/watch?v=${id}` } }
  }

  if (trustedHost(host, 'kick.com')) {
    const channel = (segments[0] ?? '').replace(/[^A-Za-z0-9_-]/g, '').toLowerCase()
    if (!channel) return { error: 'Paste a Kick channel link.' }
    return { source: { platform: 'kick', kind: 'channel', externalId: channel, embedUrl: `https://player.kick.com/${channel}?autoplay=false`, watchUrl: `https://kick.com/${channel}` } }
  }

  if (trustedHost(host, 'tiktok.com')) {
    const handle = (segments[0] ?? '').replace(/^@/, '').replace(/[^A-Za-z0-9_.]/g, '')
    if (!handle) return { error: 'Paste a TikTok live link.' }
    return { source: { platform: 'tiktok', kind: 'channel', externalId: handle, embedUrl: `https://www.tiktok.com/@${handle}/live`, watchUrl: `https://www.tiktok.com/@${handle}/live` } }
  }

  return { error: 'Supported platforms: Twitch, YouTube, Kick and TikTok.' }
}

export function embedUrlFor(source: Pick<StreamSource, 'platform' | 'kind' | 'externalId'>): string | null {
  switch (source.platform) {
    case 'twitch':
      return source.kind === 'vod' ? `https://player.twitch.tv/?video=${source.externalId}&parent=localhost&autoplay=false` : `https://player.twitch.tv/?channel=${source.externalId}&parent=localhost&autoplay=false`
    case 'youtube':
      return `https://www.youtube.com/embed/${source.externalId}`
    case 'kick':
      return `https://player.kick.com/${source.externalId}?autoplay=false`
    default:
      return null
  }
}
