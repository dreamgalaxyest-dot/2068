export const STREAM_PLATFORMS = ['twitch', 'kick', 'youtube', 'tiktok'] as const
export type StreamPlatform = (typeof STREAM_PLATFORMS)[number]
export type StreamKind = 'channel' | 'video'

export type StreamSource = {
  platform: StreamPlatform
  kind: StreamKind
  externalId: string
}

export const PLATFORM_LABELS: Record<StreamPlatform, string> = {
  twitch: 'Twitch',
  kick: 'Kick',
  youtube: 'YouTube',
  tiktok: 'TikTok',
}

const TWITCH_CHANNEL = /^[A-Za-z0-9_]{3,25}$/
const TWITCH_VIDEO = /^\d{5,15}$/
const KICK_CHANNEL = /^[A-Za-z0-9_-]{2,25}$/
const YOUTUBE_VIDEO = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_CHANNEL = /^UC[A-Za-z0-9_-]{22}$/
const TIKTOK_VIDEO = /^\d{8,25}$/

const TWITCH_RESERVED = new Set(['videos', 'directory', 'downloads', 'settings', 'subscriptions', 'turbo', 'jobs'])

/** Re-checks a stored source so a malformed document can never produce an embed URL. */
export function isValidSource(source: StreamSource): boolean {
  const { platform, kind, externalId } = source
  switch (platform) {
    case 'twitch':
      return kind === 'channel' ? TWITCH_CHANNEL.test(externalId) : TWITCH_VIDEO.test(externalId)
    case 'kick':
      return kind === 'channel' && KICK_CHANNEL.test(externalId)
    case 'youtube':
      return kind === 'channel' ? YOUTUBE_CHANNEL.test(externalId) : YOUTUBE_VIDEO.test(externalId)
    case 'tiktok':
      return kind === 'video' && TIKTOK_VIDEO.test(externalId)
    default:
      return false
  }
}

export type ParseResult = { source: StreamSource } | { error: string }

/** Turns a pasted stream or video URL into a validated platform + id. Raw URLs are never stored or embedded. */
export function parseStreamUrl(input: string): ParseResult {
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 300) return { error: 'Paste a stream or video link.' }

  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  } catch {
    return { error: 'That does not look like a valid link.' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'Only web links are supported.' }

  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '')
  const parts = url.pathname.split('/').filter(Boolean)
  const done = (platform: StreamPlatform, kind: StreamKind, externalId: string): ParseResult => {
    const source = { platform, kind, externalId }
    return isValidSource(source) ? { source } : { error: `That ${PLATFORM_LABELS[platform]} link could not be read.` }
  }

  if (host === 'twitch.tv') {
    if (parts[0] === 'videos' && parts[1]) return done('twitch', 'video', parts[1])
    if (parts.length === 1 && !TWITCH_RESERVED.has(parts[0].toLowerCase())) return done('twitch', 'channel', parts[0])
    return { error: 'Use a Twitch channel link (twitch.tv/name) or a video link.' }
  }

  if (host === 'kick.com') {
    if (parts.length === 1) return done('kick', 'channel', parts[0])
    return { error: 'Use a Kick channel link (kick.com/name).' }
  }

  if (host === 'youtu.be' && parts[0]) return done('youtube', 'video', parts[0])
  if (host === 'youtube.com') {
    const v = url.searchParams.get('v')
    if (parts[0] === 'watch' && v) return done('youtube', 'video', v)
    if ((parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'shorts') && parts[1] && parts[1] !== 'live_stream') {
      return done('youtube', 'video', parts[1])
    }
    if (parts[0] === 'channel' && parts[1]) return done('youtube', 'channel', parts[1])
    return { error: 'Use a YouTube watch link, a /live/ link, or a /channel/UC… link. @handle links cannot be embedded.' }
  }

  if (host === 'tiktok.com') {
    const videoIdx = parts.indexOf('video')
    if (videoIdx > 0 && parts[videoIdx + 1]) return done('tiktok', 'video', parts[videoIdx + 1])
    return { error: 'Use a TikTok video link (tiktok.com/@name/video/…). TikTok LIVE cannot be embedded.' }
  }

  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    return { error: 'Open the TikTok short link and paste the full tiktok.com/@name/video/… address.' }
  }

  return { error: 'Supported platforms: Twitch, Kick, YouTube and TikTok.' }
}

/**
 * Reads a per-platform "go live" input from the studio cards. Each card knows its platform, so a bare name
 * is accepted (Twitch `name`, Kick `name`, YouTube `@handle`). YouTube @handles cannot be embedded directly,
 * so they are returned separately for the server to resolve into a channel id.
 */
export type BroadcastInputResult =
  | { source: StreamSource }
  | { youtubeHandle: string }
  | { error: string }

export function parseBroadcastSource(platform: string, input: string): BroadcastInputResult {
  const trimmed = input.trim().replace(/\s+/g, ' ')
  if (!trimmed || trimmed.length > 300) return { error: 'Enter a channel name or link.' }
  const raw = trimmed.replace(/^@/, '')

  if (platform === 'twitch') {
    if (TWITCH_CHANNEL.test(raw) && !TWITCH_RESERVED.has(raw.toLowerCase())) {
      return { source: { platform: 'twitch', kind: 'channel', externalId: raw.toLowerCase() } }
    }
    const parsed = parseStreamUrl(raw)
    if ('error' in parsed) return { error: 'Enter your Twitch username (for example dreamgalaxy) or twitch.tv/yourname.' }
    if (parsed.source.platform !== 'twitch' || parsed.source.kind !== 'channel') {
      return { error: 'Enter your Twitch channel name or twitch.tv/yourname.' }
    }
    return { source: { ...parsed.source, externalId: parsed.source.externalId.toLowerCase() } }
  }

  if (platform === 'kick') {
    if (KICK_CHANNEL.test(raw) && !/^https?:/i.test(trimmed)) {
      return { source: { platform: 'kick', kind: 'channel', externalId: raw } }
    }
    const parsed = parseStreamUrl(raw)
    if ('error' in parsed) return { error: 'Enter your Kick channel name or kick.com/yourname.' }
    if (parsed.source.platform !== 'kick' || parsed.source.kind !== 'channel') {
      return { error: 'Enter your Kick channel name or kick.com/yourname.' }
    }
    return parsed
  }

  if (platform === 'youtube') {
    // @handle or youtube.com/@handle[/live] needs the channel id; return it for the server to resolve.
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !/^(www\.|m\.)?youtube\.com\//i.test(trimmed) && !/^youtu\.be\//i.test(trimmed)) {
      if (/^[A-Za-z0-9_.-]{3,60}$/.test(raw)) return { youtubeHandle: raw }
      return { error: 'Enter your YouTube @handle or a youtube.com link.' }
    }
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    try {
      const url = new URL(candidate)
      const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '')
      const parts = url.pathname.split('/').filter(Boolean)
      if (host === 'youtube.com' && parts[0]?.startsWith('@')) {
        const handle = parts[0].slice(1)
        if (/^[A-Za-z0-9_.-]{3,60}$/.test(handle)) return { youtubeHandle: handle }
      }
    } catch {
      // fall through to the shared parser for a consistent error message
    }
    const parsed = parseStreamUrl(trimmed)
    if ('error' in parsed) {
      return { error: 'Enter your YouTube @handle, a youtube.com/@handle link, a /live/ link or a /channel/UC… link.' }
    }
    if (parsed.source.platform !== 'youtube') return { error: 'Enter your YouTube @handle or a youtube.com link.' }
    return parsed
  }

  return { error: 'Choose Twitch, YouTube or Kick.' }
}

/** Accepts a bare Twitch username, an @handle, or a twitch.tv channel link. Anything else is rejected. */
export function parseTwitchChannel(input: string): ParseResult {
  const trimmed = input.trim().replace(/^@/, '')
  if (!trimmed || trimmed.length > 300) return { error: 'Enter your Twitch username or channel link.' }
  if (TWITCH_CHANNEL.test(trimmed) && !TWITCH_RESERVED.has(trimmed.toLowerCase())) {
    return { source: { platform: 'twitch', kind: 'channel', externalId: trimmed.toLowerCase() } }
  }
  const parsed = parseStreamUrl(trimmed)
  if ('error' in parsed) return { error: 'Enter your Twitch username (for example dreamgalaxy) or twitch.tv/yourname.' }
  if (parsed.source.platform !== 'twitch' || parsed.source.kind !== 'channel') {
    return { error: 'Game Share streams through Twitch. Enter your Twitch channel.' }
  }
  return { source: { ...parsed.source, externalId: parsed.source.externalId.toLowerCase() } }
}

/** Production hosts allowed to frame the Twitch player. The current page host is always added by the caller. */
export const TWITCH_PARENT_HOSTS = ['dreamgalaxyest.com', 'www.dreamgalaxyest.com'] as const

export type EmbedOptions = { autoplay?: boolean; muted?: boolean }

/** `parentHost` is the page hostname; Twitch refuses to render unless it matches. */
export function buildEmbedUrl(source: StreamSource, parentHost: string, options: EmbedOptions = {}): string | null {
  if (!isValidSource(source)) return null
  const { autoplay = false, muted = true } = options
  const id = encodeURIComponent(source.externalId)
  const flag = (value: boolean) => (value ? 'true' : 'false')
  const bit = (value: boolean) => (value ? '1' : '0')
  switch (source.platform) {
    case 'twitch': {
      const target = source.kind === 'channel' ? `channel=${id}` : `video=v${id}`
      return `https://player.twitch.tv/?${target}&parent=${encodeURIComponent(parentHost)}&muted=${flag(muted)}&autoplay=${flag(autoplay)}`
    }
    case 'kick':
      return `https://player.kick.com/${id}?autoplay=${flag(autoplay)}&muted=${flag(muted)}`
    case 'youtube': {
      const params = `autoplay=${bit(autoplay)}&mute=${bit(muted)}&playsinline=1&rel=0`
      return source.kind === 'channel'
        ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${id}&${params}`
        : `https://www.youtube-nocookie.com/embed/${id}?${params}`
    }
    case 'tiktok':
      return `https://www.tiktok.com/player/v1/${id}`
  }
}

export function sourceHref(source: StreamSource): string {
  const id = encodeURIComponent(source.externalId)
  switch (source.platform) {
    case 'twitch':
      return source.kind === 'channel' ? `https://www.twitch.tv/${id}` : `https://www.twitch.tv/videos/${id}`
    case 'kick':
      return `https://kick.com/${id}`
    case 'youtube':
      return source.kind === 'channel' ? `https://www.youtube.com/channel/${id}` : `https://www.youtube.com/watch?v=${id}`
    case 'tiktok':
      return `https://www.tiktok.com/video/${id}`
  }
}
