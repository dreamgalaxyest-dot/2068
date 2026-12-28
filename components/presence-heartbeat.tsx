'use client'

import { useEffect } from 'react'

/** Sent often enough that the 10-second online window never drops an active tab. */
const INTERVAL_MS = 4_000

function leave() {
  try {
    const body = JSON.stringify({ leave: true })
    if (navigator.sendBeacon) navigator.sendBeacon('/api/presence', new Blob([body], { type: 'application/json' }))
    else void fetch('/api/presence', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true })
  } catch {
    // Leaving is best effort; the heartbeat timeout removes the player within 10 seconds anyway.
  }
}

/** Sends the global presence heartbeat for every signed-in tab and a leave event when the tab closes. */
export function PresenceHeartbeat() {
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === 'visible') void fetch('/api/presence', { method: 'POST' }).catch(() => undefined)
    }
    const onHide = () => leave()
    beat()
    const timer = window.setInterval(beat, INTERVAL_MS)
    document.addEventListener('visibilitychange', beat)
    window.addEventListener('pagehide', onHide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
      window.removeEventListener('pagehide', onHide)
      leave()
    }
  }, [])
  return null
}
