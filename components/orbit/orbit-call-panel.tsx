'use client'

import { useEffect, useRef, useState } from 'react'
import { Lock, Mic, MicOff, PhoneOff, RefreshCcw, UsersRound, Video, VideoOff } from 'lucide-react'
import { PlayerAvatar } from '@/components/player-avatar'
import type { OrbitCall, OrbitCallParticipant, OrbitThread } from '@/lib/social/orbit'
import { useOrbitCall } from '@/components/orbit/use-orbit-call'
import { useDeepSpaceRingtone } from '@/components/orbit/use-deep-space-ringtone'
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

function useElapsed() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [])
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const controlButton =
  'flex size-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:outline-none disabled:opacity-40'
const controlOn = 'bg-cyan-300 text-slate-950 shadow-[0_0_18px_rgb(103_232_249/0.45)] hover:bg-cyan-200'
const controlOff = 'bg-white/10 text-white hover:bg-white/20'

function NamePill({ participant, local, micOn }: { participant: OrbitCallParticipant; local?: boolean; micOn: boolean }) {
  return (
    <span className="pointer-events-none flex max-w-full items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/55 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
      <span className="truncate">
        @{participant.tag}
        {local ? ' · You' : ''}
      </span>
      {micOn ? (
        <Mic className="size-3 shrink-0 text-cyan-300" aria-label="Microphone on" />
      ) : (
        <MicOff className="size-3 shrink-0 text-red-400" aria-label="Muted" />
      )}
    </span>
  )
}

function Placeholder({ participant, note }: { participant: OrbitCallParticipant; note?: string }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-indigo-950/80 to-slate-950 p-3 text-center">
      <PlayerAvatar avatar={participant.avatar} tag={participant.tag} className="size-16 rounded-2xl text-xl" />
      {note ? <span className="text-xs text-slate-300">{note}</span> : null}
    </div>
  )
}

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
    <div className="relative aspect-[3/4] min-w-0 overflow-hidden rounded-2xl border border-white/15 bg-slate-950 shadow-[0_8px_24px_rgb(0_0_0/0.45)]">
      {stream && cameraOn ? (
        <CallVideo stream={stream} muted={local} mirrored={mirrored} />
      ) : (
        <Placeholder participant={participant} note={connecting ? 'Connecting video…' : !cameraOn ? 'Camera off' : undefined} />
      )}
      <div className="absolute inset-x-1.5 bottom-1.5 flex">
        <NamePill participant={participant} local={local} micOn={micOn} />
      </div>
    </div>
  )
}

/** Full-panel Orbit call UI: a private FaceTime-style call for two, a squad grid for more. */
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
  const elapsed = useElapsed()

  const me = call.participants.find((p) => p.userId === viewerId)
  const joined = call.participants.filter((p) => p.state === 'joined')
  const remotes = joined.filter((p) => p.userId !== viewerId)
  const ringing = call.participants.filter((p) => p.state === 'ringing')
  const hasVideo = Boolean(state.localStream?.getVideoTracks().length)
  const showLocalVideo = Boolean(state.cameraOn && hasVideo && state.localStream)
  const isSquad = thread.kind !== 'dm' || remotes.length > 1
  const ended = state.callStatus === 'ended' || state.phase === 'ended'
  const connectingText =
    call.status === 'ringing'
      ? ringing.length > 0
        ? `Ringing ${ringing.map((p) => p.tag).join(', ')}…`
        : 'Starting call…'
      : null

  const gridPeople = isSquad
    ? [...remotes.map((p) => ({ p, local: false })), ...(me ? [{ p: { ...me, tag: me.tag || 'You' }, local: true }] : [])]
    : []
  const primaryRemote = remotes[0]
  useDeepSpaceRingtone(isHost && !ended && call.status === 'ringing' && remotes.length === 0)

  return (
    <div className="relative mx-auto flex h-[34rem] max-h-[85dvh] min-h-[26rem] w-full max-w-md min-w-0 flex-col overflow-hidden rounded-[2rem] border border-white/15 bg-gradient-to-b from-[#0b1030] to-[#04060f] p-2.5 text-white shadow-[0_0_40px_rgb(99_102_241/0.25)]">
      <header className="relative z-10 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-slate-900/60 px-3 py-2 backdrop-blur-md">
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/40 to-cyan-400/30 ring-1 ring-white/20',
            call.status === 'ringing' && 'animate-pulse',
          )}
          aria-hidden
        >
          <UsersRound className="size-4 text-cyan-100" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col items-center text-center">
          <h2 className="w-full truncate font-display text-xs font-bold tracking-[0.18em] uppercase">
            Orbit · {isSquad ? 'Squad chat' : 'Private call'}
          </h2>
          <p className="flex items-center gap-2 text-[11px] text-slate-300">
            <span className="flex items-center gap-1 rounded-md border border-cyan-300/30 bg-cyan-300/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-cyan-200 uppercase">
              <Lock className="size-2.5" aria-hidden /> {isSquad ? 'Private' : 'Encrypted'}
            </span>
            {isSquad ? (
              <span className="flex items-center gap-1">
                <UsersRound className="size-3" aria-hidden /> {joined.length}/{Math.max(thread.members.length, joined.length)}
              </span>
            ) : null}
            <span className="tabular-nums">{connectingText ? 'Ringing' : elapsed}</span>
          </p>
        </div>
        <span className="size-9 shrink-0" aria-hidden />
      </header>

      {state.error || state.notice ? (
        <div className="relative z-10 mt-2 flex flex-col gap-1">
          {state.error ? (
            <p role="alert" className="rounded-xl bg-red-950/80 px-3 py-2 text-xs text-red-100">
              {state.error}
            </p>
          ) : null}
          {state.notice ? (
            <p role="status" className="rounded-xl bg-amber-950/70 px-3 py-2 text-xs text-amber-100">
              {state.notice}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="relative mt-2 min-h-0 flex-1">
        {isSquad ? (
          <div className="grid size-full min-w-0 grid-cols-2 content-start gap-2 overflow-y-auto pr-0.5">
            {gridPeople.map(({ p, local }) => (
              <Tile
                key={p.userId}
                participant={p}
                stream={local ? state.localStream : state.remotes[p.userId]}
                local={local}
                mirrored={local && state.facing === 'user'}
                micOn={local ? state.micOn : p.micOn}
                cameraOn={local ? (showLocalVideo ? true : state.cameraOn) : p.cameraOn}
                connecting={!local && !state.remotes[p.userId]}
              />
            ))}
            {ringing.map((p) => (
              <div key={p.userId} className="relative aspect-[3/4] min-w-0 overflow-hidden rounded-2xl border border-dashed border-white/20 bg-white/[0.03]">
                <div className="flex size-full flex-col items-center justify-center gap-2 text-center">
                  <PlayerAvatar avatar={p.avatar} tag={p.tag} className="size-14 animate-pulse rounded-2xl text-lg" />
                  <span className="text-xs text-slate-300">Ringing @{p.tag}…</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="relative size-full overflow-hidden rounded-3xl border border-white/15 bg-slate-950">
            {primaryRemote ? (
              state.remotes[primaryRemote.userId] && primaryRemote.cameraOn ? (
                <CallVideo stream={state.remotes[primaryRemote.userId]} />
              ) : (
                <Placeholder
                  participant={primaryRemote}
                  note={!state.remotes[primaryRemote.userId] ? 'Connecting video…' : 'Camera off'}
                />
              )
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-indigo-950/70 to-slate-950 p-4 text-center">
                {ended ? (
                  <p className="text-sm text-slate-200">Call ended.</p>
                ) : (
                  <>
                    {ringing.length > 0 ? (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        {ringing.map((p) => (
                          <div key={p.userId} className="flex flex-col items-center gap-1.5">
                            <span className="relative">
                              <span className="absolute inset-0 animate-ping rounded-2xl bg-cyan-300/30" aria-hidden />
                              <PlayerAvatar avatar={p.avatar} tag={p.tag} className="relative size-20 rounded-2xl text-2xl" />
                            </span>
                            <span className="text-xs text-slate-200">@{p.tag}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <p className="text-sm text-slate-200">
                      {ringing.length > 0
                        ? `Waiting for ${ringing.length === 1 ? `@${ringing[0].tag}` : 'someone'} to answer…`
                        : 'Nobody else has joined yet.'}
                    </p>
                    <p className="text-xs text-slate-400">The call connects automatically when they accept.</p>
                  </>
                )}
              </div>
            )}

            {primaryRemote ? (
              <div className="absolute bottom-2 left-2 max-w-[70%]">
                <NamePill participant={primaryRemote} micOn={primaryRemote.micOn} />
              </div>
            ) : null}

            {me ? (
              <div className="absolute top-2 right-2 aspect-[3/4] w-[28%] min-w-20 max-w-32 overflow-hidden rounded-xl border-2 border-cyan-300/70 bg-slate-950 shadow-[0_0_16px_rgb(103_232_249/0.35)]">
                {showLocalVideo ? (
                  <CallVideo stream={state.localStream} muted mirrored={state.facing === 'user'} />
                ) : (
                  <Placeholder participant={{ ...me, tag: me.tag || 'You' }} />
                )}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-3 pb-1 text-[10px] font-semibold uppercase">
                  You
                </span>
              </div>
            ) : null}
          </div>
        )}
        {state.cameraOn && !hasVideo && state.phase === 'live' ? (
          <p className="mt-1 text-center text-[11px] text-slate-400">Camera unavailable. Sharing microphone only.</p>
        ) : null}
      </div>

      <footer className="relative z-10 mt-2 flex items-center justify-center gap-2 rounded-full border border-white/15 bg-slate-900/70 px-2.5 py-2 backdrop-blur-md">
        <button
          type="button"
          onClick={() => engine.toggleMic()}
          aria-pressed={!state.micOn}
          aria-label={state.micOn ? 'Mute microphone' : 'Unmute microphone'}
          className={cn(controlButton, state.micOn ? controlOn : 'bg-red-600 text-white hover:bg-red-500')}
        >
          {state.micOn ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => engine.toggleCamera()}
          aria-pressed={!state.cameraOn}
          aria-label={state.cameraOn ? 'Turn camera off' : 'Turn camera on'}
          className={cn(controlButton, state.cameraOn ? controlOn : 'bg-red-600 text-white hover:bg-red-500')}
        >
          {state.cameraOn ? <Video className="size-5" aria-hidden /> : <VideoOff className="size-5" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => void engine.flipCamera()}
          disabled={!hasVideo}
          aria-label={`Flip camera, currently ${state.facing === 'user' ? 'front' : 'rear'}`}
          className={cn(controlButton, controlOff)}
        >
          <RefreshCcw className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => void engine.hangUp()}
          aria-label="Hang up"
          className={cn(controlButton, 'bg-red-600 text-white shadow-[0_0_16px_rgb(239_68_68/0.5)] hover:bg-red-500')}
        >
          <PhoneOff className="size-5" aria-hidden />
        </button>
      </footer>
    </div>
  )
}
