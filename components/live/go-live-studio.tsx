'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Camera, Check, Copy, MonitorUp, Radio, Server } from 'lucide-react'
import { useLiveSession } from '@/hooks/use-live-session'
import { supportsScreenShare } from '@/lib/live/live-session'
import { LiveStage } from './live-stage'

type Ingest = { server: string; key: string; whip: string | null }

/** Browser capabilities never change during a session, so there is nothing to subscribe to. */
const subscribeNever = () => () => {}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-col gap-1 text-left">
      <span className="text-xs font-semibold text-zinc-300">{label}</span>
      <div className="flex items-center gap-2 rounded-lg bg-black/50 px-3 py-2">
        <code className="min-w-0 flex-1 truncate text-xs text-white">{value}</code>
        <button
          type="button"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/10"
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </button>
      </div>
    </div>
  )
}

/**
 * Standalone Go Live. It reuses the same `LiveSession` as in-match broadcasting, in a solo room keyed to
 * the account, so no match is needed. The seat is claimed on load so Go Live is a single click and the
 * screen picker still runs inside the user's gesture.
 */
export function GoLiveStudio({ roomId, userName }: { roomId: string; userName: string | null }) {
  const { session, state } = useLiveSession(roomId)
  const canShare = useSyncExternalStore<boolean | null>(subscribeNever, supportsScreenShare, () => null)
  const [showIngest, setShowIngest] = useState(false)
  const [ingest, setIngest] = useState<Ingest | null>(null)
  const [ingestError, setIngestError] = useState<string | null>(null)
  const [ingestLoading, setIngestLoading] = useState(false)

  useEffect(() => {
    if (!userName) return
    const timer = setTimeout(() => void session.join('competitor', userName.slice(0, 32) || 'Streamer'), 0)
    return () => clearTimeout(timer)
  }, [session, userName])

  async function loadIngest() {
    setShowIngest((v) => !v)
    if (ingest || ingestLoading) return
    setIngestLoading(true)
    setIngestError(null)
    try {
      const res = await fetch('/api/streams/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      const data = await res.json().catch(() => ({}))
      const rtmp: string | null | undefined = data?.ingest?.rtmp
      const server: string | null | undefined = data?.ingest?.rtmpServer
      if (!res.ok || !rtmp || !server) {
        setIngestError(data?.error?.message ?? data?.error ?? 'Stream keys are not available right now.')
      } else {
        setIngest({ server, key: rtmp.slice(server.length + 1), whip: data.ingest.whip ?? null })
      }
    } catch {
      setIngestError('Could not reach the streaming server. Try again shortly.')
    } finally {
      setIngestLoading(false)
    }
  }

  if (state.live) return <LiveStage session={session} state={state} title="Your live broadcast" />

  const ready = state.phase === 'joined' && !state.goingLive
  const busy = state.phase === 'joining' || state.goingLive
  const shareHref = `/live/${roomId}`
  const cameraButton = (primary: boolean) => (
    <button
      type="button"
      disabled={!ready}
      onClick={() => void session.goLive({ cameraOnly: true })}
      className={`flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-bold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60 ${
        primary ? 'bg-primary text-primary-foreground' : 'bg-white/10 text-white hover:bg-white/15'
      }`}
    >
      <Camera className="size-5" aria-hidden />
      Go Live with Camera
    </button>
  )

  return (
    <main className="flex min-h-[calc(100dvh-4rem)] items-center justify-center bg-black px-4 py-8 text-white">
      <section aria-label="Go live studio" className="flex w-full max-w-md flex-col items-center gap-4 text-center">
        <span className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold">
          <span className="size-2 rounded-full bg-zinc-400" aria-hidden />
          OFFLINE
        </span>
        <Radio className="size-10 text-primary" aria-hidden />
        <h1 className="text-balance text-2xl font-bold">Go Live</h1>
        <p className="text-pretty text-sm text-zinc-300">
          Starting a stream takes over your whole screen, like a vertical live feed, until you tap End Stream.
        </p>

        {!userName ? (
          <Link href="/sign-in?next=/go-live" className="flex h-12 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
            Sign in to go live
          </Link>
        ) : (
          <div className="flex w-full flex-col gap-3">
            {canShare ? (
              <>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => void session.goLive()}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
                >
                  <MonitorUp className="size-5" aria-hidden />
                  Share Game Screen
                </button>
                {cameraButton(false)}
              </>
            ) : canShare === false ? (
              <>
                <p className="rounded-xl bg-white/10 px-3 py-2 text-pretty text-xs text-zinc-200">
                  Your phone browser cannot capture the screen. Stream with your camera, or send gameplay from a console or an app like OBS with a stream key.
                </p>
                {cameraButton(true)}
              </>
            ) : (
              cameraButton(true)
            )}

            <button
              type="button"
              onClick={() => void loadIngest()}
              aria-expanded={showIngest}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-white/20 text-sm font-semibold text-white hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              <Server className="size-4" aria-hidden />
              External stream key (RTMP)
            </button>

            {showIngest ? (
              <div className="flex flex-col gap-3 rounded-2xl bg-white/5 p-3">
                {ingestLoading ? <p role="status" className="text-xs text-zinc-300">Creating your stream key…</p> : null}
                {ingestError ? <p role="alert" className="text-pretty text-xs text-amber-200">{ingestError}</p> : null}
                {ingest ? (
                  <>
                    <p className="text-pretty text-left text-xs text-zinc-300">
                      Paste these into OBS, Streamlabs, or your console&apos;s broadcast settings. Keep the key private.
                    </p>
                    <CopyField label="Server" value={ingest.server} />
                    <CopyField label="Stream key" value={ingest.key} />
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        {busy ? <p role="status" className="text-xs text-zinc-300">{state.goingLive ? 'Starting your stream…' : 'Connecting…'}</p> : null}
        {state.error ? <p role="alert" className="rounded-xl bg-red-950/80 px-3 py-2 text-pretty text-xs text-red-100">{state.error}</p> : null}
        {state.notice ? <p role="status" className="rounded-xl bg-amber-950/80 px-3 py-2 text-pretty text-xs text-amber-100">{state.notice}</p> : null}

        {userName ? (
          <p className="text-pretty text-xs text-zinc-300">
            Viewers watch at{' '}
            <Link href={shareHref} className="font-semibold text-white underline underline-offset-4">
              {shareHref}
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
