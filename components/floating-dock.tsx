'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export const FLOATING_DOCK_ID = 'floating-dock'

/**
 * The single fixed stack for every floating prompt (install banner, daily backing reminder, theme player).
 * Items sit in one flex column so they stack with a gap instead of covering each other. Give each item an
 * `order-*` class: lower numbers sit closer to the bottom edge.
 */
export function FloatingDock() {
  return (
    <div
      id={FLOATING_DOCK_ID}
      className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md flex-col-reverse gap-3 md:right-6 md:left-auto md:mx-0 md:w-full"
    />
  )
}

/** Renders its children inside the shared dock so they can never overlap one another. */
export function DockItem({ order, children }: { order: 1 | 2 | 3; children: ReactNode }) {
  const [dock, setDock] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setDock(document.getElementById(FLOATING_DOCK_ID))
  }, [])

  if (!dock) return null

  const orderClass = order === 1 ? 'order-1' : order === 2 ? 'order-2' : 'order-3'
  return createPortal(<div className={`pointer-events-auto ${orderClass} flex flex-col items-end`}>{children}</div>, dock)
}
