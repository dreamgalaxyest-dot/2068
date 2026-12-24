import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * URL layout for the self-hosted media server. MEDIAMTX_SERVER_URL is the public origin (host only matters);
 * each protocol base can be overridden when ports or paths differ. MediaMTX serves RTMP/WebRTC/HLS itself;
 * HTTP-FLV needs an FLV-capable origin such as SRS, so it has its own override (STREAM_FLV_BASE_URL).
 */
function origin(): URL | null {
  const raw = process.env.MEDIAMTX_SERVER_URL?.trim()
  if (!raw) return null
  try {
    return new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
}

const trimSlash = (value: string) => value.replace(/\/+$/, '')

function base(envName: string, port: number, protocol: 'http' | 'rtmp' | 'default'): string | null {
  const override = process.env[envName]?.trim()
  if (override) return trimSlash(override)
  const o = origin()
  if (!o) return null
  const scheme = protocol === 'rtmp' ? 'rtmp:' : o.protocol
  return `${scheme}//${o.hostname}:${port}/live`
}

export function isStreamingConfigured(): boolean {
  return origin() !== null
}

export function playbackUrls(streamKey: string): { flv: string | null; hls: string | null } {
  const flv = base('STREAM_FLV_BASE_URL', 8080, 'default')
  const hls = base('STREAM_HLS_BASE_URL', 8888, 'default')
  return {
    flv: flv ? `${flv}/${streamKey}.flv` : null,
    hls: hls ? `${hls}/${streamKey}/index.m3u8` : null,
  }
}

/** Broadcaster-only ingest endpoints. The publish token is a secret and must only be returned to the broadcaster. */
export function ingestUrls(streamKey: string, publishToken: string) {
  const rtmp = base('MEDIAMTX_RTMP_URL', 1935, 'rtmp')
  const whip = base('MEDIAMTX_WHIP_URL', 8889, 'default')
  return {
    rtmp: rtmp ? `${rtmp}/${streamKey}?token=${publishToken}` : null,
    rtmpServer: rtmp,
    whip: whip ? `${whip}/${streamKey}/whip` : null,
    whipBearerToken: publishToken,
  }
}

/** Public path id, safe to appear in playback URLs. 24 url-safe characters. */
export const newStreamKey = () => randomBytes(18).toString('base64url')

/** Secret that authorizes publishing. Only its SHA-256 is stored. */
export const newPublishToken = () => randomBytes(32).toString('base64url')

export const hashPublishToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function publishTokenMatches(token: string, storedHash: string): boolean {
  const a = Buffer.from(hashPublishToken(token), 'hex')
  const b = Buffer.from(storedHash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
