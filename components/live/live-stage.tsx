'use client'

import { useCallback, useState } from 'react'
import useSWR from 'swr'
import { Eye, Mic, MicOff, RefreshCcw, Star, Video, VideoOff, X } from 'lucide-react'
import { useImmersive } from '@/hooks/use-immersive'
import { useFullscreen } from '@/hooks/use-fullscreen'
import { cn } from '@/lib/utils'
import { QUALITY_PRESETS } from '@/lib/live/types'
import type { LiveSession, LiveState } from '@/lib/live/live-session'
import type { RankTier } from '@/lib/data'
import { ArenaHud, CosmicBackdrop, CosmicFrame } from './cosmic-arena'
import { FullscreenToggle } from './fullscreen-toggle'
import { MovableFacecam } from './movable-facecam'
import { ChatFeed } from './stream-hud'
import { PlayerProfileSheet } from './player-profile-sheet'
import { VideoSurface } from './video-surface'

const glass = 'bg-black/45 backdrop-blur-md text-white'
const iconButton = `flex size-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-50 ${glass}`

export function GalaxyWatermark() {
  return (
    <div
      className="relative flex size-12 items-center justify-center rounded-full bg-black/55 ring-1 ring-white/30 backdrop-blur-md"
      role="img"
      aria-label="DG galaxy logo"
    >
      <svg viewBox="0 0 48 48" className="absolute size-12 animate-[spin_14s_linear_infinite]" aria-hidden>
        <ellipse cx="24" cy="24" rx="21" ry="8" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-primary" transform="rotate(-25 24 24)" />
        <ellipse cx="24" cy="24" rx="21" ry="8" fill="none" stroke="white" strokeOpacity="0.5" strokeWidth="1" transform="rotate(35 24 24)" />
        <circle cx="42" cy="17" r="1.8" fill="white" />
      </svg>
      <span className="relative text-xs font-black tracking-tight text-white">DG</span>
    </div>
  )
}

/**
 * Full-screen broadcaster view. It is `fixed inset-0` so it covers the site header and tabs on every
 * browser, and `useImmersive` upgrades it to real fullscreen where the browser allows it. It stays mounted
 * only while the session is live: End Stream or the close button ends the broadcast and returns to setup.
 */
const NO_EXTRA_CHAT: { id: number; user: string; text: string }[] = []
const playerFetcher = (url: string) => fetch(url).then((r) => r.json() as Promise<{ found?: boolean; minCents?: number }>)

const telemetryFetcher = (url: string) =>
  fetch(url).then((r) => r.json() as Promise<{ tier?: RankTier; purseCents?: number; matchCount?: number }>)

export function LiveStage({
  session,
  state,
  title,
  backHandle,
  matchId,
}: {
  session: LiveSession
  state: LiveState
  title?: string
  /** The player viewers can back from this stream. Omit for a solo stream with no match to back. */
  backHandle?: string
  matchId?: string
}) {
  useImmersive(true)
  const fullscreen = useFullscreen<HTMLDivElement>()
  const theater = fullscreen.active
  const [profile, setProfile] = useState<string | null>(null)
  const closeProfile = useCallback(() => setProfile(null), [])
  const { data: target } = useSWR(backHandle ? `/api/players/${encodeURIComponent(backHandle)}` : null, playerFetcher)
  const minLabel = target?.found && target.minCents ? ` ($${(target.minCents / 100).toFixed(target.minCents % 100 === 0 ? 0 : 2)} min)` : ''

  const { data: telemetry } = useSWR('/api/live/telemetry', telemetryFetcher, { refreshInterval: 15000 })

  const hudData = {
    tier: telemetry?.tier,
    purseCents: telemetry?.purseCents ?? 0,
    matchCount: telemetry?.matchCount ?? 0,
    viewers: state.viewerCount,
    live: true,
    modeLabel: state.localScreen ? 'Game Share' : 'Camera',
  }

  const camera = state.localCamera
  const screen = state.localScreen
  const mirrorCamera = state.facing === 'user'
  const hasCamera = !!camera?.getVideoTracks().length
  const screenWithFacecam = !!screen && hasCamera

  const end = () => session.endLive()

  return (
    <div
      ref={fullscreen.ref}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Live broadcast'}
      className={cn(
        'fixed inset-0 z-[60] isolate flex h-dvh w-screen items-center justify-center gap-6 overflow-hidden bg-[#040712] text-white md:px-6 md:py-12',
        theater && 'md:p-0',
      )}
    >
      <CosmicBackdrop />
      <ArenaHud side="left" data={hudData} className={theater ? 'md:hidden' : undefined} />
      <CosmicFrame className={cn('h-full md:w-auto', theater && 'md:aspect-auto md:w-full md:max-w-none md:p-0')}>
      <VideoSurface
        stream={screen ?? camera}
        muted
        mirrored={!screen && mirrorCamera}
        label={screen ? 'Your shared screen' : 'Your live broadcast'}
        className={cn('absolute inset-0 bg-black', screen ? 'object-contain' : 'object-cover')}
      />
      {screenWithFacecam ? <MovableFacecam stream={camera} mirrored={mirrorCamera} /> : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent px-3 pb-10 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="pointer-events-auto flex items-start gap-2">
          <button type="button" onClick={end} aria-label="Exit live and end stream" className={iconButton}>
            <X className="size-5" aria-hidden />
          </button>
          <div className="flex flex-col gap-1.5">
            <div className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ${glass}`}>
              <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden />
              LIVE
            </div>
            <div className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums ${glass}`} aria-live="polite">
              <Eye className="size-3.5" aria-hidden />
              {state.viewerCount.toLocaleString()} watching
            </div>
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <FullscreenToggle active={fullscreen.active} onToggle={fullscreen.toggle} />
          <GalaxyWatermark />
        </div>
      </div>

      {state.notice ? (
        <p role="status" className="absolute inset-x-4 top-[calc(5.5rem+env(safe-area-inset-top))] z-20 mr-32 rounded-xl bg-black/70 px-3 py-2 text-pretty text-xs text-amber-200">
          {state.notice}
        </p>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pt-16 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <ChatFeed extra={NO_EXTRA_CHAT} onUserClick={setProfile} />

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5" role="toolbar" aria-label="Broadcast controls" data-no-swipe>
          <button
            type="button"
            onClick={() => void session.flipCamera()}
            disabled={!hasCamera}
            aria-label={`Flip camera, currently ${state.facing === 'user' ? 'front' : 'rear'}`}
            className={`${iconButton} bg-white/20 ring-1 ring-white/50`}
          >
            <RefreshCcw className="size-5" aria-hidden />
          </button>
          <button type="button" onClick={() => session.toggleMic()} aria-pressed={!state.micOn} aria-label={state.micOn ? 'Mute microphone' : 'Unmute microphone'} className={iconButton}>
            {state.micOn ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5 text-red-400" aria-hidden />}
          </button>
          <button type="button" onClick={() => session.toggleCamera()} aria-pressed={!state.cameraOn} aria-label={state.cameraOn ? 'Turn camera off' : 'Turn camera on'} className={iconButton}>
            {state.cameraOn ? <Video className="size-5" aria-hidden /> : <VideoOff className="size-5 text-red-400" aria-hidden />}
          </button>
          <label className="sr-only" htmlFor="stage-quality">Stream quality</label>
          <select
            id="stage-quality"
            value={state.quality}
            onChange={(e) => session.setQuality(e.target.value as typeof state.quality)}
            className={`h-11 shrink-0 rounded-full px-3 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none ${glass}`}
          >
            {QUALITY_PRESETS.map((p) => (
              <option key={p.id} value={p.id} className="bg-zinc-900 text-white">
                {p.label} · {p.detail}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={end}
            className="flex h-12 flex-1 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            End Stream
          </button>
          {backHandle ? (
            <button
              type="button"
              onClick={() => setProfile(backHandle)}
              className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              <Star className="size-4" aria-hidden />
              Back Player{minLabel}
            </button>
          ) : null}
        </div>
      </div>

      </CosmicFrame>
      <ArenaHud side="right" data={hudData} className={theater ? 'md:hidden' : undefined} />

      <PlayerProfileSheet handle={profile} onClose={closeProfile} matchId={matchId} />
    </div>
  )
}
