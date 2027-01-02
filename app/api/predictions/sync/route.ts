import { maybeSyncScores } from '@/lib/predictions/engine'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return true
  const header = request.headers.get('authorization')
  if (header === `Bearer ${secret}`) return true
  return new URL(request.url).searchParams.get('secret') === secret
}

/** Pulls ESPN scoreboards, locks started games past the cutoff and auto-grades FINAL games. */
async function run(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  try {
    // Short server-side throttle so public callers cannot hammer the ESPN endpoints.
    const result = await maybeSyncScores(30_000)
    return Response.json({ ok: true, ...result })
  } catch (error) {
    console.error('[predictions/sync] failed', error)
    return Response.json({ ok: false, error: 'Prediction sync failed.' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}
