'use client'

import { useEffect, useRef, useState } from 'react'
import { SkipForward, Volume2, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Pulls the first MP4/WebM media file URL out of a VAST XML document. */
function parseVastMedia(xml: string): string | null {
  try {
    const doc = new DOMParser().parseFromString(xml, 'text/xml')
    const files = Array.from(doc.querySelectorAll('MediaFile'))
      .map((el) => ({ url: el.textContent?.trim() ?? '', type: el.getAttribute('type') ?? '' }))
      .filter((f) => f.url)
    const playable = files.find((f) => f.type === 'video/mp4' || f.type === 'video/webm')
    return playable?.url ?? files[0]?.url ?? null
  } catch {
    return null
  }
}

/**
 * Optional VAST video pre-roll before a stream or VOD. It stays inside the player area, offers a Skip
 * button, and falls through to the stream at once when no tag is configured, the ad fails, or the
 * network is slow. Chat and the rest of the page are never blocked.
 */
export function VastPreroll({
  tagUrl,
  children,
  className,
}: {
  /** VAST tag. Defaults to NEXT_PUBLIC_VAST_PREROLL_URL. */
  tagUrl?: string
  children: React.ReactNode
  className?: string
}) {
  const tag = tagUrl ?? process.env.NEXT_PUBLIC_VAST_PREROLL_URL
  const [phase, setPhase] = useState<'loading' | 'playing' | 'done'>(tag ? 'loading' : 'done')
  const [media, setMedia] = useState<string | null>(null)
  const [muted, setMuted] = useState(true)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!tag) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 3000)
    fetch(tag, { signal: controller.signal, cache: 'no-store' })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error('vast'))))
      .then((xml) => {
        const src = parseVastMedia(xml)
        if (src) {
          setMedia(src)
          setPhase('playing')
        } else {
          setPhase('done')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPhase('done')
        else setPhase('done')
      })
      .finally(() => window.clearTimeout(timer))
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [tag])

  useEffect(() => {
    if (phase !== 'playing' || !media) return
    videoRef.current?.play().catch(() => {
      // If the browser blocks playback, skip straight to the stream.
      setPhase('done')
    })
  }, [phase, media])

  if (phase === 'done' || !tag) {
    return <div className={className}>{children}</div>
  }

  return (
    <div className={cn('relative', className)}>
      {phase === 'loading' ? (
        <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-border bg-black text-xs text-muted-foreground">
          Loading stream…
        </div>
      ) : media ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
          <video
            ref={videoRef}
            src={media}
            muted={muted}
            playsInline
            className="absolute inset-0 size-full object-contain"
            onEnded={() => setPhase('done')}
            onError={() => setPhase('done')}
          />
          <div className="absolute top-3 left-3 rounded bg-black/70 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-white uppercase">
            Ad
          </div>
          <div className="absolute right-3 bottom-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="flex items-center gap-1 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/90"
            >
              {muted ? <VolumeX className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
              {muted ? 'Unmute ad' : 'Mute ad'}
            </button>
            <button
              type="button"
              onClick={() => setPhase('done')}
              className="flex items-center gap-1 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/90"
            >
              <SkipForward className="size-3.5" aria-hidden />
              Skip ad
            </button>
          </div>
        </div>
      ) : (
        <div className={className}>{children}</div>
      )}
    </div>
  )
}
