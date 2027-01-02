'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import {
  Camera,
  Cast,
  Check,
  ExternalLink,
  Flame,
  Loader2,
  Mic,
  MicOff,
  MonitorUp,
  Play,
  Radio,
  Tv,
  type LucideIcon,
} from 'lucide-react'
import { useLiveSession } from '@/hooks/use-live-session'
import { supportsScreenShare } from '@/lib/live/live-session'
import { QUALITY_PRESETS, type QualityPreset } from '@/lib/live/types'
import { ArenaBadges, CosmicBackdrop, DgGlowLogo } from './cosmic-arena'
import { LiveStage } from './live-stage'
import { ObsIngestPanel } from './obs-ingest-panel'
import { cn } from '@/lib/utils'

type SourceId = 'native' | 'obs' | 'twitch' | 'youtube' | 'kick'
type ExternalSource = Exclude<SourceId, 'native' | 'obs'>

const noopSubscribe = () => () => {}

const CARDS: { id: SourceId; title: string; detail: string; icon: LucideIcon; badge?: string }[] = [
  {
    id: 'native',
    title: 'Native Screen Share',
    detail: 'Share your screen or gameplay right here with optional FaceCam.',
    icon: MonitorUp,
    badge: 'Primary',
  },
  { id: 'obs', title: 'OBS / Streamlabs', detail: 'Get a persistent stream key and RTMP server for your encoder.', icon: Cast },
  { id: 'twitch', title: 'Twitch', detail: 'Embed your Twitch channel in your DG live room.', icon: Tv },
  { id: 'youtube', title: 'YouTube', detail: 'Embed a YouTube live broadcast with DG live chat.', icon: Play },
  { id: 'kick', title: 'Kick', detail: 'Embed your Kick channel with DG live chat.', icon: Flame },
]

const EXTERNAL: Record<ExternalSource, { label: string; placeholder: string; hint: string }> = {
  twitch: {
    label: 'Twitch channel or link',
    placeholder: 'yourname or twitch.tv/yourname',
    hint: 'Stream from your phone with Twitch Stream Games, a console, or OBS on PC. Viewers watch it here with DG live chat.',
  },
  youtube: {
    label: 'YouTube live link or @handle',
    placeholder: '@yourhandle or youtube.com/@yourhandle or a /live/ link',
    hint: 'Use your YouTube @handle, a youtube.com/@handle link, a youtube.com/live/… link or a /channel/UC… link.',
  },
  kick: {
    label: 'Kick channel or link',
    placeholder: 'yourname or kick.com/yourname',
    hint: 'Enter your Kick channel name or kick.com/yourname. Viewers watch it here with DG live chat.',
  },
}

/**
 * Standalone Go Live Studio. Four structured broadcast sources, Native first:
 * 1. Native Screen Share — built-in WebRTC capture of this device's screen/gameplay (or camera) with a movable
 *    FaceCam overlay, mic toggle and adaptive bitrate. It joins the signaling room directly, so it never needs
 *    a media server or an external app.
 * 2. Twitch / 3. YouTube / 4. Kick — announce a validated channel/live link; viewers watch it at /live/<key>
 *    inside DG's frame next to DG live chat.
 */
export function GoLiveStudio({ roomId, userName }: { roomId: string; userName: string | null }) {
  const { session, state } = useLiveSession(roomId)
  const canShareScreen = useSyncExternalStore(noopSubscribe, supportsScreenShare, () => false)
  const [source, setSource] = useState<SourceId>('native')
  const [facecam, setFacecam] = useState(true)
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  const [quality, setQuality] = useState<QualityPreset['id']>('high')
  const [inputs, setInputs] = useState<Record<ExternalSource, string>>({ twitch: '', youtube: '', kick: '' })
  const [externalBusy, setExternalBusy] = useState(false)
  const [externalError, setExternalError] = useState<string | null>(null)
  const [liveHref, setLiveHref] = useState<string | null>(null)
  const [livePlatform, setLivePlatform] = useState<ExternalSource | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userName) return
    const timer = setTimeout(() => void session.join('competitor', userName.slice(0, 32) || 'Streamer'), 0)
    return () => clearTimeout(timer)
  }, [session, userName])

  useEffect(() => {
    session.setQuality(quality)
  }, [session, quality])

  if (state.live) return <LiveStage session={session} state={state} title="Your live broadcast" roomId={roomId} />

  const ready = state.phase === 'joined' && !state.goingLive
  const connecting = state.phase === 'joining' || state.goingLive
  const shareHref = `/live/${roomId}`

  async function startNative(kind: 'screen' | 'camera') {
    setError(null)
    try {
      if (kind === 'screen') await session.goLive({ source: 'screen', facecam })
      else await session.goLive({ source: 'camera', facing })
    } catch {
      setError('Camera or screen access is unavailable here. Allow permissions and try again, or go live with Twitch, YouTube or Kick.')
    }
  }

  async function announce() {
    if (source === 'native' || source === 'obs') return
    const platform = source
    const value = inputs[platform].trim()
    if (!value) {
      setExternalError(EXTERNAL[platform].label + ' is required.')
      return
    }
    setExternalBusy(true)
    setExternalError(null)
    try {
      const res = await fetch('/api/live/external', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ platform, channel: value }),
      })
      const data = (await res.json().catch(() => null)) as { href?: string; error?: string } | null
      if (!res.ok || !data?.href) {
        setExternalError(typeof data?.error === 'string' ? data.error : 'Could not start your broadcast. Try again shortly.')
        return
      }
      setLiveHref(data.href)
      setLivePlatform(platform)
    } catch {
      setExternalError('Could not reach the server. Check your connection and try again.')
    } finally {
      setExternalBusy(false)
    }
  }

  async function endExternal() {
    setExternalBusy(true)
    await fetch('/api/live/external', { method: 'DELETE' }).catch(() => undefined)
    setLiveHref(null)
    setLivePlatform(null)
    setExternalBusy(false)
  }

  return (
    <main className="relative isolate flex min-h-[calc(100dvh-4rem)] items-start justify-center px-4 py-8 text-white">
      <CosmicBackdrop />
      <section aria-label="Go live studio" className="flex w-full max-w-2xl flex-col items-center gap-4 text-center">
        <DgGlowLogo className="size-16" />
        <span className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold backdrop-blur-md">
          <span className={cn('size-2 rounded-full', liveHref ? 'animate-pulse bg-red-500' : 'bg-zinc-400')} aria-hidden />
          {liveHref ? 'LIVE' : 'OFFLINE'}
        </span>
        <h1 className="text-balance text-2xl font-bold">Go Live Studio</h1>
        <p className="max-w-xl text-pretty text-sm text-zinc-300">
          Pick where your stream comes from. Native Screen Share runs right in this browser; Twitch, YouTube and Kick
          play in your DG live room next to DG live chat.
        </p>
        <ArenaBadges className="justify-center" />

        {!userName ? (
          <Link
            href="/sign-in?next=/go-live"
            className="flex h-12 w-full max-w-sm items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
          >
            Sign in to go live
          </Link>
        ) : liveHref && livePlatform ? (
          <div className="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-left backdrop-blur-xl">
            <p role="status" className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <Check className="size-4" aria-hidden /> You are live on {EXTERNAL[livePlatform].label}
            </p>
            <p className="text-xs text-zinc-300">Viewers watch your stream and chat with you at:</p>
            <Link
              href={liveHref}
              className="flex items-center gap-1.5 text-sm font-semibold break-all text-white underline underline-offset-4"
            >
              {liveHref} <ExternalLink className="size-3.5 shrink-0" aria-hidden />
            </Link>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link
                href={liveHref}
                className="flex h-11 flex-1 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                Open your live room
              </Link>
              <button
                type="button"
                disabled={externalBusy}
                onClick={() => void endExternal()}
                className="flex h-11 flex-1 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
              >
                {externalBusy ? 'Ending…' : 'End Stream'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-3">
            <div role="radiogroup" aria-label="Broadcast source" className="grid w-full gap-2 text-left sm:grid-cols-2">
              {CARDS.map(({ id, title, detail, icon: Icon, badge }) => {
                const active = source === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSource(id)
                      setExternalError(null)
                    }}
                    className={cn(
                      'flex items-start gap-3 rounded-2xl border p-3 text-left backdrop-blur-md transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                      active ? 'border-white/80 bg-white/15' : 'border-white/10 bg-white/5 hover:bg-white/10',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-xl',
                        active ? 'bg-white text-black' : 'bg-white/10 text-zinc-200',
                      )}
                    >
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                        {title}
                        {badge ? (
                          <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-cyan-200 uppercase">
                            {badge}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-pretty text-xs text-zinc-300">{detail}</span>
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex w-full flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-left backdrop-blur-xl">
              {source === 'native' ? (
                <>
                  <div>
                    <p className="text-sm font-bold">Adaptive bitrate</p>
                    <div role="radiogroup" aria-label="Stream quality" className="mt-2 grid grid-cols-3 gap-1.5">
                      {QUALITY_PRESETS.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          role="radio"
                          aria-checked={quality === q.id}
                          onClick={() => setQuality(q.id)}
                          className={cn(
                            'flex flex-col items-center rounded-xl border px-2 py-1.5 text-center transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                            quality === q.id ? 'border-white bg-white text-black' : 'border-white/15 bg-black/30 text-zinc-200 hover:bg-white/10',
                          )}
                        >
                          <span className="text-xs font-bold">{q.label}</span>
                          <span className="text-[10px] leading-tight opacity-80">{q.detail}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={state.micOn}
                      onClick={() => session.toggleMic()}
                      className={cn(
                        'flex h-10 items-center gap-2 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                        state.micOn ? 'border-white/25 bg-white/10 text-white' : 'border-red-400/50 bg-red-500/20 text-red-200',
                      )}
                    >
                      {state.micOn ? <Mic className="size-4" aria-hidden /> : <MicOff className="size-4" aria-hidden />}
                      {state.micOn ? 'Mic on' : 'Mic muted'}
                    </button>
                    <div role="radiogroup" aria-label="Camera for camera broadcasts" className="flex h-10 items-center gap-1 rounded-full border border-white/25 bg-white/10 p-1">
                      {(['user', 'environment'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          role="radio"
                          aria-checked={facing === f}
                          onClick={() => setFacing(f)}
                          className={cn(
                            'h-8 rounded-full px-3 text-xs font-bold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                            facing === f ? 'bg-white text-black' : 'text-zinc-200',
                          )}
                        >
                          {f === 'user' ? 'Front camera' : 'Rear camera'}
                        </button>
                      ))}
                    </div>
                    {canShareScreen ? (
                      <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 text-xs font-bold">
                        <input
                          type="checkbox"
                          checked={facecam}
                          onChange={(e) => setFacecam(e.target.checked)}
                          className="size-4 accent-[#22d3ee]"
                        />
                        FaceCam overlay
                      </label>
                    ) : null}
                  </div>

                  {canShareScreen ? (
                    <>
                      <p className="text-pretty text-xs text-zinc-300">
                        Share your whole screen, a window or a gameplay tab. With FaceCam on, your camera floats in a
                        movable picture-in-picture box over the stream.
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => void startNative('screen')}
                          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                        >
                          {state.goingLive ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <MonitorUp className="size-5" aria-hidden />}
                          {state.goingLive ? 'Starting…' : 'Start Screen Share'}
                        </button>
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => void startNative('camera')}
                          className="flex h-12 items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-bold text-white hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                        >
                          <Camera className="size-5" aria-hidden />
                          Broadcast camera instead
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-pretty text-xs text-zinc-300">
                        This device cannot capture its screen directly. Broadcast your camera now, or go live through
                        Twitch, YouTube or Kick from the cards above.
                      </p>
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => void startNative('camera')}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                      >
                        {state.goingLive ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Camera className="size-5" aria-hidden />}
                        {state.goingLive ? 'Starting…' : 'Start Camera Broadcast'}
                      </button>
                      <div className="flex flex-wrap gap-2">
                        {(['twitch', 'youtube', 'kick'] as const).map((id) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setSource(id)}
                            className="rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                          >
                            Use {EXTERNAL[id].label.split(' ')[0]}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              ) : source === 'obs' ? (
                <ObsIngestPanel />
              ) : (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void announce()
                  }}
                >
                  <p className="text-pretty text-xs text-zinc-300">{EXTERNAL[source].hint}</p>
                  <label htmlFor="external-channel" className="text-xs font-semibold text-zinc-200">
                    {EXTERNAL[source].label}
                  </label>
                  <input
                    id="external-channel"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={inputs[source]}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [source]: e.target.value }))}
                    placeholder={EXTERNAL[source].placeholder}
                    className="h-11 rounded-lg bg-black/50 px-3 text-sm text-white placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                  />
                  {externalError ? (
                    <p role="alert" className="text-pretty text-xs text-amber-200">
                      {externalError}
                    </p>
                  ) : null}
                  <button
                    type="submit"
                    disabled={externalBusy || !inputs[source].trim()}
                    className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                  >
                    {externalBusy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Radio className="size-5" aria-hidden />}
                    {externalBusy ? 'Starting…' : `Start broadcast on ${EXTERNAL[source].label.split(' ')[0]}`}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {connecting ? (
          <p role="status" className="text-xs text-zinc-300">
            {state.goingLive ? 'Starting your stream…' : 'Preparing your studio…'}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-xl bg-red-950/80 px-3 py-2 text-pretty text-xs text-red-100">
            {error}
          </p>
        ) : null}
        {state.error ? (
          <p role="alert" className="rounded-xl bg-red-950/80 px-3 py-2 text-pretty text-xs text-red-100">
            {state.error}
          </p>
        ) : null}
        {state.notice ? (
          <p role="status" className="rounded-xl bg-amber-950/80 px-3 py-2 text-pretty text-xs text-amber-100">
            {state.notice}
          </p>
        ) : null}

        {userName ? (
          <p className="text-pretty text-xs text-zinc-300">
            Viewers watch at{' '}
            <Link href={liveHref ?? shareHref} className="font-semibold text-white underline underline-offset-4">
              {liveHref ?? shareHref}
            </Link>
          </p>
        ) : null}
        <Link href="/matches" className="text-xs text-zinc-300 underline underline-offset-4">
          Watch a stream instead
        </Link>
      </section>
    </main>
  )
}
