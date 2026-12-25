'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { Hand } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TrophyKind } from '@/components/trophy/trophy-models'

const TrophyCanvas = dynamic(() => import('@/components/trophy/trophy-models').then((m) => m.TrophyCanvas), {
  ssr: false,
  loading: () => <div className="size-full animate-pulse rounded-2xl bg-white/5" aria-hidden="true" />,
})

type Props = {
  kind: TrophyKind
  holder?: string | null
  label: string
  className?: string
}

/** A touch-rotatable 3D award. Rendering pauses while it is scrolled out of view. */
export function TrophyViewer({ kind, holder = null, label, className }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '120px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${label}. Drag or swipe to rotate, pinch or scroll to zoom.`}
      className={cn(
        'relative h-72 w-full overflow-hidden rounded-2xl border border-border bg-[radial-gradient(ellipse_at_50%_35%,rgba(124,92,255,0.22),rgba(5,8,22,0.9)_70%)] sm:h-80',
        className,
      )}
    >
      {visible ? <TrophyCanvas kind={kind} holder={holder} active /> : null}
      <span className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-black/50 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur">
        <Hand className="size-3" aria-hidden="true" />
        Drag to rotate 360°
      </span>
    </div>
  )
}
