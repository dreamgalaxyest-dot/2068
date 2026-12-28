import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Reject oversized bodies so a caller cannot make us buffer arbitrary data.
const MAX_BODY_BYTES = 1_000_000
// Deliveries carrying a timestamp older (or newer) than this are rejected to block replays.
const TIMESTAMP_TOLERANCE_SECONDS = 300

class BodyTooLargeError extends Error {}

async function readRawBody(request: Request): Promise<string> {
  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_BODY_BYTES) throw new BodyTooLargeError()

  const raw = await request.text()
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) throw new BodyTooLargeError()
  return raw
}

function parsePayload(raw: string, contentType: string): unknown {
  if (raw.length === 0) return null
  if (contentType.includes('application/json') || contentType.includes('+json')) {
    return JSON.parse(raw)
  }
  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw))
  }
  return raw
}

/**
 * Accepts `sha256=<hex>` or bare `<hex>` from `x-webhook-signature`
 * (or GitHub-style `x-hub-signature-256`). When `x-webhook-timestamp` is sent,
 * the signed content is `<timestamp>.<raw body>` and the timestamp must be fresh.
 */
function isSignatureValid(request: Request, raw: string, secret: string): boolean {
  const header =
    request.headers.get('x-webhook-signature') ?? request.headers.get('x-hub-signature-256')
  if (!header) return false

  const provided = header.trim().replace(/^sha256=/i, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(provided)) return false

  const timestamp = request.headers.get('x-webhook-timestamp')
  let signedContent = raw
  if (timestamp !== null) {
    const seconds = Number(timestamp)
    if (!Number.isFinite(seconds)) return false
    if (Math.abs(Date.now() / 1000 - seconds) > TIMESTAMP_TOLERANCE_SECONDS) return false
    signedContent = `${timestamp}.${raw}`
  }

  const expected = createHmac('sha256', secret).update(signedContent).digest()
  return timingSafeEqual(expected, Buffer.from(provided, 'hex'))
}

/**
 * Public webhook receiver, served at https://dreamgalaxyest.com/webhooks
 * (see the rewrite in next.config.mjs). Every delivery must carry a valid
 * HMAC-SHA256 signature made with WEBHOOK_SIGNING_SECRET. Verified deliveries
 * are acknowledged immediately with 200 OK; payload handling must stay non-blocking.
 */
export async function POST(request: Request) {
  const secret = process.env.WEBHOOK_SIGNING_SECRET
  if (!secret) {
    console.error('[webhooks] WEBHOOK_SIGNING_SECRET is not configured; rejecting delivery')
    return NextResponse.json({ error: 'Webhook receiver is not configured' }, { status: 503 })
  }

  let raw: string
  try {
    raw = await readRawBody(request)
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
    }
    return NextResponse.json({ error: 'Unable to read payload' }, { status: 400 })
  }

  if (!isSignatureValid(request, raw, secret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  try {
    const payload = parsePayload(raw, request.headers.get('content-type') ?? '')
    console.log('[webhooks] verified delivery', {
      contentType: request.headers.get('content-type'),
      payloadType: Array.isArray(payload) ? 'array' : typeof payload,
    })
  } catch {
    // A signed but malformed payload is still acknowledged; retrying it would not fix it.
    console.warn('[webhooks] verified delivery had an unparseable payload')
  }

  return NextResponse.json({ received: true }, { status: 200 })
}
