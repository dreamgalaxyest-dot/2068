import { handleMediaServerEvent } from '@/lib/arena/streams'
import { headerSecret, secretMatches } from '@/lib/fintech/http'

export const dynamic = 'force-dynamic'

/**
 * Media server callback for on_publish / on_unpublish (SRS), MediaMTX external authentication and the
 * MediaMTX ready / not-ready hooks. Protected by MEDIAMTX_WEBHOOK_SECRET (header or bearer; ?secret= only
 * when MEDIAMTX_WEBHOOK_ALLOW_QUERY_SECRET=true).
 * A denied publish returns 401, which both servers treat as rejection; SRS expects `{ code: 0 }` to accept.
 */
export async function POST(request: Request) {
  const expected = process.env.MEDIAMTX_WEBHOOK_SECRET
  if (!expected) return Response.json({ error: 'Webhook is not configured.' }, { status: 503 })
  // Query strings end up in access logs, so ?secret= is only honoured when explicitly enabled for media servers that cannot send headers.
  const queryAllowed = process.env.MEDIAMTX_WEBHOOK_ALLOW_QUERY_SECRET === 'true'
  const provided = headerSecret(request, 'x-webhook-secret') ?? (queryAllowed ? new URL(request.url).searchParams.get('secret') : null)
  if (!secretMatches(provided, expected)) return Response.json({ error: 'Unauthorized.' }, { status: 401 })

  const event = await request.json().catch(() => null)
  if (!event || typeof event !== 'object') return Response.json({ error: 'Invalid payload.' }, { status: 400 })

  try {
    const result = await handleMediaServerEvent(event)
    if (!result.allow) return Response.json({ code: 1, error: result.reason }, { status: 401 })
    return Response.json({ code: 0 })
  } catch (error) {
    console.error('[stream-hook] failed', error)
    return Response.json({ error: 'Handler failed.' }, { status: 500 })
  }
}
