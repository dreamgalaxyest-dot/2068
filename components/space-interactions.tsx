'use client'

import { useEffect } from 'react'

// Publishes pointer and scroll position as CSS variables so planets, the hero photo
// and glass cards can react without any React re-render.
export function SpaceInteractions() {
  useEffect(() => {
    const root = document.documentElement
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let pointer: { x: number; y: number } | null = null

    const flush = () => {
      frame = 0
      root.style.setProperty('--sy', String(Math.round(window.scrollY)))
      if (!pointer) return
      if (!reduced.matches) {
        root.style.setProperty('--px', ((pointer.x / window.innerWidth - 0.5) * 2).toFixed(3))
        root.style.setProperty('--py', ((pointer.y / window.innerHeight - 0.5) * 2).toFixed(3))
      }
      for (const card of document.querySelectorAll<HTMLElement>('.glass-spot')) {
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${pointer.x - rect.left}px`)
        card.style.setProperty('--my', `${pointer.y - rect.top}px`)
      }
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(flush)
    }

    const onPointer = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY }
      schedule()
    }

    flush()
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('scroll', schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  return null
}
