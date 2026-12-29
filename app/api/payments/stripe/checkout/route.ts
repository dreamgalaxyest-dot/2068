import { NextResponse } from 'next/server'

// Dream Galaxy runs on CloutBucks only. Card payments are switched off.
export function POST() {
  return NextResponse.json({ error: 'Cash payments are not available. Dream Galaxy uses CloutBucks only.' }, { status: 410 })
}

export const GET = POST
