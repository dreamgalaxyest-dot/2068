import { store } from '@/lib/db/doc-store'
import { assertNotLocked, recordFailure } from '@/lib/rate-limit'
import { HttpError } from '@/lib/session'
import { getProfiles } from '@/lib/profiles'
import { getPlayerSummary, getRecentMatches } from '@/lib/stats'
import { tierForRating } from '@/lib/data'
import { TAG_PATTERN } from '@/lib/tag-pattern'
import { officialTierName, tierMinimumCents, tierRankOf } from '@/lib/tiers'

export const dynamic = 'force-dynamic'

const LOOKUP_MAX_PER_WINDOW = 60
const LOOKUP_WINDOW_MS = 60_000

type Ctx = { params: Promise<{ handle: string }> }

/** Public player card: handle, rank and the last five verified matches. Unknown handles return `found: false`. */
export async function GET(request: Request, { params }: Ctx) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  const limitKey = `player-lookup:${ip}`
  try {
    await assertNotLocked(limitKey, LOOKUP_MAX_PER_WINDOW)
    await recordFailure(limitKey, LOOKUP_WINDOW_MS)
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) {
      return Response.json({ error: 'Too many lookups. Slow down and try again shortly.' }, { status: 429, headers: { 'Retry-After': '60' } })
    }
    console.error('[players] rate limit check failed', error)
  }

  const { handle: raw } = await params
  let handle: string
  try {
    handle = decodeURIComponent(raw).trim()
  } catch {
    return Response.json({ found: false, handle: '' })
  }
  if (!TAG_PATTERN.test(handle)) return Response.json({ found: false, handle })

  try {
    const claim = await store().collection('usernames').doc(handle.toLowerCase()).get()
    const userId = claim.exists ? claim.data()?.userId : undefined
    if (typeof userId !== 'string') return Response.json({ found: false, handle })

    const [summary, matches, profiles] = await Promise.all([
      getPlayerSummary(userId),
      getRecentMatches(userId, 5),
      getProfiles([userId]),
    ])
    const profile = profiles.get(userId)
    return Response.json({
      found: true,
      handle: profile?.tag || handle,
      avatar: profile?.avatar || '',
      mainGame: profile?.mainGame || '',
      sr: summary.sr,
      userId,
      tier: officialTierName(tierForRating(summary.sr)),
      tierRank: tierRankOf(tierForRating(summary.sr)),
      minCents: tierMinimumCents(tierForRating(summary.sr)),
      wins: summary.wins,
      losses: summary.losses,
      position: summary.position,
      matches,
    })
  } catch (error) {
    console.error('[players] lookup failed', error)
    return Response.json({ found: false, handle, error: 'Could not load this player right now.' }, { status: 200 })
  }
}
