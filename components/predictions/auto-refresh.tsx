'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Re-renders the current server page on an interval so live scores and leaders stay fresh. */
export function AutoRefresh({ ms = 45_000 }: { ms?: number }) {
  const router = useRouter()
  useEffect(() => {
    const id = window.setInterval(() => router.refresh(), ms)
    return () => window.clearInterval(id)
  }, [router, ms])
  return null
}
