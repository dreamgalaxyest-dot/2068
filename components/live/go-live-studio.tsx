'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Gamepad2, Link2, MonitorUp, Radio } from 'lucide-react'
import { useLiveSession } from '@/hooks/use-live-session'
import { supportsScreenShare } from '@/lib/live/live-session'
import { ArenaBadges, CosmicBackdrop, DgGlowLogo } from './cosmic-arena'
import { LiveStage } from './live-stage'

type Panel = 'native' | 'external'

const noopSubscribe = () => () => {}

/**
 * Standalone Go Live. "Go Live" reuses the same `LiveSession` as in-match broadcasting in a solo room keyed
 * to the account; "Go Live Game Share" announces the broadcaster's Twitch channel (mobile Stream Games,
 * console, or OBS) and plays it inside DG's frame next to DG's own chat.
 */
export function GoLiveStudio({ roomId, userName }: { roomId: string; userName: string | null }) {
  const { session, state } = useLiveSession(roomId)
  const [mode, setMode] = useState<Panel>('native')
  const [gameShareOpen, setGameShareOpen] = useState(false)
  const [channel, setChannel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [liveHref, setLiveHref] = useState<string | null>(null)
  const [facecam, setFacecam] = useState(true)
  const canShareScreen = useSyncExternalStore(noopSubscribe, supportsScreenShare, () => false)

  useEffect(() => {
    if (!userName) return
    const timer = setTimeout(() => void session.join('competitor', userName.slice(0, 32) || 'Streamer'), 0)
    return () => clearTimeout(timer)
  }, [session, userName])

  async function announceGameShare() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/live/external', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) setError(typeof data?.error === 'string' ? data.error : 'Could not announce your stream.')
      else setLiveHref(data.href as string)
    } catch {
      setError('Could not reach the server. Try again shortly.')
    } finally {
      setBusy(false)
    }
  }

  async function endGameShare() {
    setBusy(true)
    await fetch('/api/live/external', { method: 'DELETE' }).catch(() => {})
    setLiveHref(null)
    setBusy(false)
  }

  if (state.live) return <LiveStage session={session} state={state} title="Your live broadcast" />

  const ready = state.phase === 'joined' && !state.goingLive
  const connecting = state.phase === 'joining' || state.goingLive
  const shareHref = `/live/${roomId}`
  const showGameShareForm = mode === 'external' || gameShareOpen

  return (
    <main className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-8 text-white">
      <CosmicBackdrop />
      <section aria-label="Go live studio" className="flex w-full max-w-md flex-col items-center gap-4 text-center">
        <DgGlowLogo className="size-16" />
        <span className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold backdrop-blur-md">
          <span className="size-2 rounded-full bg-zinc-400" aria-hidden />
          OFFLINE
        </span>
        <h1 className="text-balance text-2xl font-bold">Go Live</h1>
        <p className="text-pretty text-sm text-zinc-300">
          Starting a stream takes over your whole screen, like a vertical live feed, until you tap End Stream.
        </p>
        <ArenaBadges className="justify-center" />

        {!userName ? (
          <Link href="/sign-in?next=/go-live" className="flex h-12 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
            Sign in to go live
          </Link>
        ) : (
          <div className="flex w-full flex-col gap-3">
            <div role="tablist" aria-label="Stream mode" className="grid grid-cols-2 gap-1 rounded-full bg-white/10 p-1">
              {([
                ['native', 'Stream here', Radio],
                ['external', 'Link a stream', Link2],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => setMode(id)}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-xs font-bold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none ${
                    mode === id ? 'bg-white text-black' : 'text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>

            {mode === 'native' ? (
              <button
                type="button"
                disabled={!ready}
                onClick={() => void session.goLive()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
              >
                <Radio className="size-5" aria-hidden />
                Go Live
              </button>
            ) : null}

            {mode === 'native' && !liveHref ? (
              <button
                type="button"
                aria-expanded={gameShareOpen}
                onClick={() => setGameShareOpen((open) => !open)}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[#22d3ee]/60 bg-[#22d3ee]/10 px-6 text-sm font-bold text-[#22d3ee] backdrop-blur-md hover:bg-[#22d3ee]/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                <Gamepad2 className="size-5" aria-hidden />
                Go Live Game Share
              </button>
            ) : null}

            {showGameShareForm ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-left backdrop-blur-xl">
                {mode === 'native' && !liveHref ? (
                  <div className="flex flex-col gap-2 border-b border-white/10 pb-3">
                    <p className="text-sm font-bold">Share this screen</p>
                    {canShareScreen ? (
                      <>
                        <p className="text-pretty text-xs text-zinc-300">
                          Broadcast your screen, window or tab straight from DreamGalaxyEst, no other app needed.
                        </p>
                        <label className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                          <input
                            type="checkbox"
                            checked={facecam}
                            onChange={(e) => setFacecam(e.target.checked)}
                            className="size-4 accent-[#22d3ee]"
                          />
                          Add my FaceCam
                        </label>
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => void session.goLive({ source: 'screen', facecam })}
                          className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                        >
                          <MonitorUp className="size-5" aria-hidden />
                          Share screen and go live
                        </button>
                      </>
                    ) : (
                      <p className="text-pretty text-xs text-zinc-300">
                        This browser cannot capture its own screen, which is how iPhone and Android work. Use Twitch below instead.
                      </p>
                    )}
                  </div>
                ) : null}
                <p className="text-pretty text-xs text-zinc-300">
                  {mode === 'native' ? 'Or stream with Twitch. ' : ''}
                  Stream gameplay from iPhone or Android with Twitch&apos;s Stream Games (optional FaceCam), from PS5 or Xbox with
                  Twitch streaming, or from PC with OBS. Enter your Twitch channel and viewers watch it here with DG live chat.
                </p>
                {liveHref ? (
                  <>
                    <p role="status" className="text-xs font-semibold text-emerald-300">You are live. Viewers watch at</p>
                    <Link href={liveHref} className="break-all text-sm font-semibold text-white underline underline-offset-4">
                      {liveHref}
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void endGameShare()}
                      className="flex h-11 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                    >
                      End Stream
                    </button>
                  </>
                ) : (
                  <>
                    <label htmlFor="twitch-channel" className="text-xs font-semibold text-zinc-300">Twitch channel or link</label>
                    <input
                      id="twitch-channel"
                      type="text"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={channel}
                      onChange={(e) => setChannel(e.target.value)}
                      placeholder="yourname or twitch.tv/yourname"
                      className="h-11 rounded-lg bg-black/50 px-3 text-sm text-white placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                    />
                    {error ? <p role="alert" className="text-pretty text-xs text-amber-200">{error}</p> : null}
                    <button
                      type="button"
                      disabled={busy || !channel.trim()}
                      onClick={() => void announceGameShare()}
                      className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                    >
                      <Gamepad2 className="size-5" aria-hidden />
                      {busy ? 'Announcing…' : 'Start Game Share'}
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        )}

        {connecting ? <p role="status" className="text-xs text-zinc-300">{state.goingLive ? 'Starting your stream…' : 'Connecting…'}</p> : null}
        {state.error ? <p role="alert" className="rounded-xl bg-red-950/80 px-3 py-2 text-pretty text-xs text-red-100">{state.error}</p> : null}
        {state.notice ? <p role="status" className="rounded-xl bg-amber-950/80 px-3 py-2 text-pretty text-xs text-amber-100">{state.notice}</p> : null}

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
