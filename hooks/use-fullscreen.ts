'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }

function fullscreenElement() {
  const doc = document as FullscreenDocument
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null
}

async function exitFullscreen() {
  const doc = document as FullscreenDocument
  if (doc.exitFullscreen) await doc.exitFullscreen()
  else await doc.webkitExitFullscreen?.()
}

/** Classes that make an element cover the whole viewport when the browser cannot enter real fullscreen. */
export const PSEUDO_FULLSCREEN_CLASS = 'fixed inset-0 z-[70] h-dvh w-screen'

/**
 * Full screen for one element. It uses the browser Fullscreen API on the attached ref, and where the browser
 * refuses (iPhone Safari only allows it on <video>) it falls back to a fixed full-viewport takeover, so the
 * toggle works on every device. `active` is true in either mode; `pseudo` tells the caller to also apply
 * `PSEUDO_FULLSCREEN_CLASS`. Escape leaves the takeover, matching the native fullscreen behavior.
 */
export function useFullscreen<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null)
  const requested = useRef(false)
  const [real, setReal] = useState(false)
  const [pseudo, setPseudo] = useState(false)

  useEffect(() => {
    const sync = () => {
      const el = ref.current
      const current = fullscreenElement()
      const inside = !!el && !!current && (current === el || current.contains(el))
      if (!inside) requested.current = false
      setReal(inside)
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
      if (requested.current && fullscreenElement()) void exitFullscreen().catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!pseudo) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPseudo(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [pseudo])

  const toggle = useCallback(() => {
    const el = ref.current as FullscreenElement | null
    if (!el) return
    if (pseudo) return setPseudo(false)
    if (real) return void exitFullscreen().catch(() => {})
    const request = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el)
    if (!request) return setPseudo(true)
    requested.current = true
    Promise.resolve(request()).catch(() => {
      requested.current = false
      setPseudo(true)
    })
  }, [pseudo, real])

  return { ref, active: real || pseudo, pseudo, toggle }
}
