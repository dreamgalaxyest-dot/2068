'use client'

import { useEffect, useRef } from 'react'
import { Mic, MicOff, PhoneOff, RefreshCcw, Video, VideoOff } from 'lucide-react'
import { PlayerAvatar } from '@/components/player-avatar'
import type { OrbitCall, OrbitCallParticipant, OrbitThread } from '@/lib/social/orbit'
import { useOrbitCall } from '@/components/orbit/use-orbit-call'
import { cn } from '@/lib/utils'

function CallVideo({
  stream,
  muted,
  mirrored,
  className,
}: {
  stream: MediaStream | null | undefined
  muted?: boolean
  mirrored?: boolean
  className?: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.srcObject !== (stream ?? null)) el.srcObject = stream ?? null
    if (stream) void el.play().catch(() => undefined)
  }, [stream])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn('size-full object-cover', className)}
      style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}

const controlButton =
  'flex size-12 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-40'

function Tile({
  participant,
  stream,
  local,
  mirrored,
  micOn,
  cameraOn,
  connecting,
}: {
  participant: OrbitCallParticipant
  stream?: MediaStream | null
  local?: boolean
  mirrored?: boolean
  micOn: boolean
  cameraOn: boolean
  connecting?: boolean
}) {
  return (
    <div className="relative aspect-video min-h-36 overflow-hidden rounded-2xl border border-white/10 bg-black/60">
      {stream && cameraOn ? (
        <CallVideo stream={stream} muted={local} mirrored={mirrored} />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-white/[0.06] to-black/40 p-3 text-center">
          <PlayerAvatar avatar={participant.avatar} tag={participant.tag} className="size-14 rounded-2xl text-lg" />
          <span className="max-w-full truncate text-sm font-semibold text-white">{participant.tag}</span>
          {connecting ? <span className="text-xs text-zinc-400">Connecting video…</span> : null}
          {!cameraOn ? <span className="text-xs text-zinc-400">Camera off</span> : null}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent px-2.5 pb-2 pt-6">
        <span className="truncate text-xs font-semibold text-white">
          {participant.tag}
          {local ? ' (you)' : ''}
        </span>
        {micOn ? (
          <Mic className="size-3.5 shrink-0 text-emerald-300" aria-label="Microphone on" />
        ) : (
          <MicOff className="size-3.5 shrink-0 text-red-400" aria-label="Muted" />
        )}
      </div>
    </div>
  )
}

/** Full-panel Messenger/FaceTime-style call UI rendered inside the Orbit chat panel while a call is joined. */
export function OrbitCallPanel({
  thread,
  call,
  viewerId,
  onEnded,
}: {
  thread: OrbitThread
  call: OrbitCall
  viewerId: string
  onEnded: () => void
}) {
  const isHost = call.hostId === viewerId
  const { engine, state } = useOrbitCall(thread.id, call.id, viewerId, isHost, onEnded)

  const me = call.participants.find((p) => p.userId === viewerId)
  const joined = call.participants.filter((p) => p.state === 'joined')
  const remotes = joined.filter((p) => p.userId !== viewerId)
  const ringing = call.participants.filter((p) => p.state === 'ringing')
  const hasVideo = Boolean(state.localStream?.getVideoTracks().length)
  const showLocalVideo = state.cameraOn && hasVideo && state.localStream

  return (
    <div className="flex h-[32rem] max-h-full min-h-[28rem] flex-col bg-[#05070f] text-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'size-2 shrink-0 rounded-full',
              call.status === 'ringing' ? 'animate-pulse bg-amber-400' : 'animate-pulse bg-emerald-400',
            )}
            aria-hidden
          />
          <h2 className="truncate text-sm font-semibold">
            {call.status === 'ringing'
              ? ringing.length > 0
                ? `Ringing ${ringing.map((p) => p.tag).join(', ')}…`
                : 'Starting call…'
              : `Orbit call · ${joined.length} in call`}
          </h2>
        </div>
        {thread.kind !== 'dm' ? <span className="truncate text-xs text-zinc-400">{thread.title}</span> : null}
      </header>

      {state.error || state.notice ? (
        <div className="flex flex-col gap-1 px-3 pt-2">
          {state.error ? (
            <p role="alert" className="rounded-lg bg-red-950/80 px-3 py-2 text-xs text-red-100">
              {state.error}
            </p>
          ) : null}
          {state.notice ? (
            <p role="status" className="rounded-lg bg-amber-950/70 px-3 py-2 text-xs text-amber-100">
              {state.notice}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <div className={cn('grid gap-3', remotes.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
          {remotes.map((p) => (
            <Tile
              key={p.userId}
              participant={p}
              stream={state.remotes[p.userId]}
              micOn={p.micOn}
              cameraOn={p.cameraOn}
              connecting={!state.remotes[p.userId]}
            />
          ))}
          {remotes.length === 0 ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-4 text-center">
              {state.callStatus === 'ended' || state.phase === 'ended' ? (
                <p className="text-sm text-zinc-300">Call ended.</p>
              ) : (
                <>
                  {ringing.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {ringing.map((p) => (
                        <div key={p.userId} className="flex flex-col items-center gap-1">
                          <PlayerAvatar avatar={p.avatar} tag={p.tag} className="size-14 animate-pulse rounded-2xl text-lg" />
                          <span className="text-xs text-zinc-300">{p.tag}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <p className="text-sm text-zinc-300">
                    {ringing.length > 0
                      ? `Waiting for ${ringing.length === 1 ? ringing[0].tag : 'someone'} to answer…`
                      : 'Nobody else has joined yet.'}
                  </p>
                  <p className="text-xs text-zinc-500">Keep this open — the call connects automatically when they accept.</p>
                </>
              )}
            </div>
          ) : null}
        </div>

        {me ? (
          <div className="mx-auto w-full max-w-xs">
            <Tile
              participant={{ ...me, tag: me.tag || 'You' }}
              stream={state.localStream}
              local
              mirrored={state.facing === 'user'}
              micOn={state.micOn}
              cameraOn={showLocalVideo ? true : state.cameraOn}
            />
            {state.cameraOn && !hasVideo && state.phase === 'live' ? (
              <p className="mt-1 text-center text-[11px] text-zinc-400">Camera unavailable — sharing microphone only.</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <footer className="flex items-center justify-center gap-3 border-t border-white/10 bg-black/40 px-3 py-3">
        <button
          type="button"
          onClick={() => engine.toggleMic()}
          aria-pressed={!state.micOn}
          aria-label={state.micOn ? 'Mute microphone' : 'Unmute microphone'}
          className={cn(controlButton, state.micOn ? 'bg-white/15 hover:bg-white/25' : 'bg-red-600 hover:bg-red-500')}
        >
          {state.micOn ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => engine.toggleCamera()}
          aria-pressed={!state.cameraOn}
          aria-label={state.cameraOn ? 'Turn camera off' : 'Turn camera on'}
          className={cn(controlButton, state.cameraOn ? 'bg-white/15 hover:bg-white/25' : 'bg-red-600 hover:bg-red-500')}
        >
          {state.cameraOn ? <Video className="size-5" aria-hidden /> : <VideoOff className="size-5" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => void engine.flipCamera()}
          disabled={!hasVideo}
          aria-label={`Flip camera, currently ${state.facing === 'user' ? 'front' : 'rear'}`}
          className={cn(controlButton, 'bg-white/15 hover:bg-white/25')}
        >
          <RefreshCcw className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => void engine.hangUp()}
          aria-label="Hang up"
          className={cn(controlButton, 'w-auto gap-2 bg-red-600 px-5 text-sm font-bold hover:bg-red-500')}
        >
          <PhoneOff className="size-5" aria-hidden />
          Hang up
        </button>
      </footer>
    </div>
  )
}
