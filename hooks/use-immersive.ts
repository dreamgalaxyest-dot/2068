'use client'

import { useEffect } from 'react'

/**
 * While `active`, locks page scroll for a `fixed inset-0 h-dvh` surface that covers the site chrome. Real
 * browser fullscreen is left to the user's full screen toggle (`useFullscreen`), so the stage never
 * switches layout on its own.
 */
export function useImmersive(active: boolean) {
  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    root.classList.add('immersive')

    return () => {
      document.body.style.overflow = previousOverflow
      root.classList.remove('immersive')
    }
  }, [active])
}
