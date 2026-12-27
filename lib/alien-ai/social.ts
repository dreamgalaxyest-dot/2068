import 'server-only'
import { FintechError } from '@/lib/fintech/errors'

export const SOCIAL_PLATFORMS = ['youtube', 'instagram', 'tiktok', 'kick', 'twitch', 'capcut'] as const
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]

export const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.dreamgalaxyest.com').replace(/\/+$/, '')

const MAX_CAPTION_CHARS = 2000

export function isSocialPlatform(value: unknown): value is SocialPlatform {
  return typeof value === 'string' && (SOCIAL_PLATFORMS as readonly string[]).includes(value.toLowerCase())
}

/** Webhook URLs are read per call so a rotated environment variable takes effect without a redeploy of this module. */
function webhookFor(platform: SocialPlatform): URL | null {
  const raw = process.env[`DG_${platform.toUpperCase()}_WEBHOOK_URL`]?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

/** Only links back to this site are allowed in outgoing posts. */
export function safeShareUrl(value: unknown): string {
  if (typeof value !== 'string' || !value) return SITE_ORIGIN
  try {
    const url = new URL(value)
    return url.origin === SITE_ORIGIN ? url.toString() : SITE_ORIGIN
  } catch {
    return SITE_ORIGIN
  }
}

export type BroadcastInput = {
  platforms: unknown
  caption: unknown
  shareUrl?: unknown
  capcutScript?: unknown
  dispatchedBy: string
}

/** Posts to each requested channel's webhook. A channel without a webhook is reported as not sent, never as sent. */
export async function dispatchBroadcast(input: BroadcastInput): Promise<Record<string, string>> {
  const caption = typeof input.caption === 'string' ? input.caption.trim().slice(0, MAX_CAPTION_CHARS) : ''
  if (!Array.isArray(input.platforms) || input.platforms.length === 0 || !caption) {
    throw new FintechError(400, 'Select at least one platform and enter broadcast copy.', 'invalid_input')
  }
  const invalid = input.platforms.find((p) => !isSocialPlatform(p))
  if (invalid !== undefined) throw new FintechError(400, `Unknown platform: ${String(invalid).slice(0, 30)}`, 'invalid_input')

  const platforms = [...new Set((input.platforms as string[]).map((p) => p.toLowerCase() as SocialPlatform))]
  const shareUrl = safeShareUrl(input.shareUrl)
  const capcutScript = typeof input.capcutScript === 'string' ? input.capcutScript.slice(0, 6000) : ''
  const results: Record<string, string> = {}

  await Promise.all(
    platforms.map(async (platform) => {
      const url = webhookFor(platform)
      if (!url) {
        results[platform] = `Not sent: no HTTPS webhook set (add DG_${platform.toUpperCase()}_WEBHOOK_URL)`
        return
      }
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            platform,
            brand: 'DreamGalaxyEst',
            dispatchedBy: input.dispatchedBy.slice(0, 60),
            caption,
            capcutScript,
            shareUrl,
            timestamp: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(10_000),
          redirect: 'error',
        })
        results[platform] = res.ok ? 'Sent' : `Failed (webhook returned ${res.status})`
      } catch {
        results[platform] = 'Failed (webhook unreachable)'
      }
    }),
  )

  return results
}
