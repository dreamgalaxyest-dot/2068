'use client'

import { useEffect } from 'react'

const INTERVAL_MS = 45_000

export function PresenceHeartbeat() {
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === 'visible') void fetch('/api/presence', { method: 'POST' }).catch(() => undefined)
    }
    beat()
    const timer = window.setInterval(beat, INTERVAL_MS)
    document.addEventListener('visibilitychange', beat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [])
  return null
}
