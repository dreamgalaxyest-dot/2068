'use client'

import { Maximize, Minimize } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Full screen button shared by every Go Live view (broadcaster stage, viewer tiles, linked and Game Share streams). */
export function FullscreenToggle({ active, onToggle, className }: { active: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      aria-label={active ? 'Exit full screen' : 'Enter full screen'}
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
        className,
      )}
    >
      {active ? <Minimize className="size-5" aria-hidden /> : <Maximize className="size-5" aria-hidden />}
    </button>
  )
}
