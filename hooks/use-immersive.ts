'use client'

import { useEffect } from 'react'

/**
 * While `active`, locks page scroll and asks the browser for true fullscreen. iPhone Safari does not allow
 * the Fullscreen API on arbitrary elements, so callers must also render a `fixed inset-0 h-dvh` surface;
 * that CSS takeover is the guaranteed path and the API is a best-effort upgrade.
 */
export function useImmersive(active: boolean) {
  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    root.classList.add('immersive')
    const request = root.requestFullscreen?.bind(root)
    if (request && !document.fullscreenElement) void request().catch(() => {})

    return () => {
      document.body.style.overflow = previousOverflow
      root.classList.remove('immersive')
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {})
    }
  }, [active])
}
