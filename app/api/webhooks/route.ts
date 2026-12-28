import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Reject oversized bodies so an unauthenticated caller cannot make us buffer arbitrary data.
const MAX_BODY_BYTES = 1_000_000

async function parsePayload(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? ''
  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_BODY_BYTES) return null

  const raw = await request.text()
  if (raw.length === 0 || raw.length > MAX_BODY_BYTES) return null

  if (contentType.includes('application/json') || contentType.includes('+json')) {
    return JSON.parse(raw)
  }
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw))
  }
  return raw
}

/**
 * Public webhook receiver, served at https://dreamgalaxyest.com/webhooks
 * (see the rewrite in next.config.mjs). It acknowledges every delivery with
 * 200 OK so senders never retry; payload handling must stay non-blocking.
 */
export async function POST(request: Request) {
  try {
    const payload = await parsePayload(request)
    const payloadType = Array.isArray(payload) ? 'array' : typeof payload
    console.log('[webhooks] received', {
      contentType: request.headers.get('content-type'),
      payloadType,
    })
  } catch {
    // A malformed payload is still acknowledged; retrying it would not fix it.
    console.warn('[webhooks] received an unparseable payload')
  }

  return NextResponse.json({ received: true }, { status: 200 })
}
