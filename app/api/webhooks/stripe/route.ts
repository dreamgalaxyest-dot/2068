import { NextResponse } from 'next/server'

// Nothing is charged in cash, so there are no Stripe events to process.
export function POST() {
  return NextResponse.json({ error: 'Stripe webhooks are disabled. Dream Galaxy uses CloutBucks only.' }, { status: 410 })
}
