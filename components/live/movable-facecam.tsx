'use client'

import { useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { VideoSurface } from './video-surface'

type Position = { x: number; y: number }

/**
 * Facecam overlay the broadcaster can drag anywhere on the stage and resize. Position is clamped to the
 * stage so it can never be dragged off screen, and arrow keys move it for keyboard users.
 */
export function MovableFacecam({ stream, mirrored }: { stream: MediaStream | undefined; mirrored: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startX: number; startY: number; origin: Position } | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [large, setLarge] = useState(false)

  function clamp(next: Position): Position {
    const el = boxRef.current
    const parent = el?.parentElement
    if (!el || !parent) return next
    return {
      x: Math.min(Math.max(0, next.x), parent.clientWidth - el.offsetWidth),
      y: Math.min(Math.max(0, next.y), parent.clientHeight - el.offsetHeight),
    }
  }

  function currentPosition(): Position {
    const el = boxRef.current
    return position ?? { x: el?.offsetLeft ?? 0, y: el?.offsetTop ?? 0 }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { startX: event.clientX, startY: event.clientY, origin: currentPosition() }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (!active) return
    setPosition(clamp({ x: active.origin.x + event.clientX - active.startX, y: active.origin.y + event.clientY - active.startY }))
  }

  function onPointerUp() {
    drag.current = null
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = 16
    const delta: Record<string, Position> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }
    const move = delta[event.key]
    if (!move) return
    event.preventDefault()
    const base = currentPosition()
    setPosition(clamp({ x: base.x + move.x, y: base.y + move.y }))
  }

  const style = position ? { left: position.x, top: position.y } : undefined

  return (
    <div
      ref={boxRef}
      role="group"
      tabIndex={0}
      aria-label="Facecam. Drag or use arrow keys to move it."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      style={style}
      data-no-swipe
      className={`absolute z-10 aspect-[3/4] touch-none cursor-grab overflow-hidden rounded-2xl ring-2 ring-white/60 active:cursor-grabbing focus-visible:ring-4 focus-visible:ring-white focus-visible:outline-none ${
        large ? 'w-40' : 'w-24'
      } ${position ? '' : 'right-3 top-[calc(5.5rem+env(safe-area-inset-top))]'}`}
    >
      <VideoSurface stream={stream} muted mirrored={mirrored} label="Webcam preview" className="object-cover" />
      <button
        type="button"
        onClick={() => setLarge((v) => !v)}
        aria-label={large ? 'Shrink facecam' : 'Enlarge facecam'}
        className="absolute right-1 bottom-1 flex size-8 items-center justify-center rounded-full bg-black/60 text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
      >
        {large ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
      </button>
    </div>
  )
}
