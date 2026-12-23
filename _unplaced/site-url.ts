import 'server-only'
import { headers } from 'next/headers'
import { HttpError } from '@/lib/session'

function origin(value: string | undefined): string | null {
  if (!value) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

/** Origins this deployment is known to serve, mirroring the trusted origins used by sign-in. */
function trustedOrigins(): string[] {
  const production = process.env.NODE_ENV === 'production'
  const candidates = production
    ? [
        process.env.BETTER_AUTH_URL,
        process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
        process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
      ]
    : [
        process.env.BETTER_AUTH_URL,
        process.env.V0_DEV_APP_URL,
        process.env.V0_RUNTIME_URL,
        process.env.V0_BUILD_URL,
        process.env.V0_SANDBOX_URL,
        'http://localhost:3000',
      ]
  return [...new Set(candidates.map((value) => origin(value || undefined)).filter((value): value is string => Boolean(value)))]
}

/**
 * The origin to put in links that third parties redirect users to. The request's Host headers are only
 * used when they match a trusted origin, so a forged header cannot send someone to another site.
 */
export async function trustedRequestOrigin(): Promise<string> {
  const trusted = trustedOrigins()
  if (!trusted.length) throw new HttpError(500, 'The site address is not configured.')
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  const proto = h.get('x-forwarded-proto') ?? 'https'
  const requested = host ? origin(`${proto}://${host}`) : null
  return requested && trusted.includes(requested) ? requested : trusted[0]
}
