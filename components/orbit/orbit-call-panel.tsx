'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowLeftRight,
  Lock,
  Mic,
  MicOff,
  MonitorUp,
  Orbit as OrbitIcon,
  PhoneOff,
  RefreshCcw,
  Send,
  Sparkles,
  UserPlus,
  Video,
  VideoOff,
} from 'lucide-react'
import { LiveAvatarSession, SessionEvent } from '@heygen/liveavatar-web-sdk'
import { PlayerAvatar } from '@/components/player-avatar'
import type { OrbitCall, OrbitCallParticipant, OrbitThread } from '@/lib/social/orbit'
import { useOrbitCall } from '@/components/orbit/use-orbit-call'
import { screenShareSupport } from '@/lib/webrtc/screen-share'
import { cn } from '@/lib/utils'

const noopSubscribe = () => () => {}

function CallVideo({
  stream,
  muted,
  mirrored,
  contain,
  className,
}: {
  stream: MediaStream | null | undefined
  muted?: boolean
  mirrored?: boolean
  contain?: boolean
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
      className={cn('size-full', contain ? 'object-contain' : 'object-cover', className)}
      style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}

function CallTimer({ startedAt }: { startedAt: string }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = new Date(startedAt).getTime()
    const tick = () => setSeconds(Number.isFinite(start) ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0)
    const first = window.setTimeout(tick, 0)
    const timer = window.setInterval(tick, 1000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [startedAt])
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const label = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return <span className="tabular-nums">{label}</span>
}

const circleButton =
  'flex size-12 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-40'

const circleOn = 'bg-cyan-400 text-slate-950 shadow-[0_0_20px_-4px_rgba(34,211,238,0.9)] hover:bg-cyan-300'
const circleOff = 'bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20 backdrop-blur-md'
const circleAlert = 'bg-red-500/25 text-red-200 ring-1 ring-red-400/50 hover:bg-red-500/35'

type AvatarTurn = { role: 'user' | 'assistant'; content: string }

/** The avatar speaks plain text, so strip code, links and markdown marks before sending the reply. */
function spokenText(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, 'I put the details in the caption.')
    .replace(/https?:\/\/\S+/g, 'link')
    .replace(/[*#_`>|~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600)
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
          <Mic className="size-3.5 shrink-0 text-cyan-300" aria-label="Microphone on" />
        ) : (
          <MicOff className="size-3.5 shrink-0 text-red-400" aria-label="Muted" />
        )}
      </div>
    </div>
  )
}

type CameraView = {
  participant: OrbitCallParticipant
  stream: MediaStream | null | undefined
  local: boolean
  mirrored: boolean
  micOn: boolean
  cameraOn: boolean
  connecting: boolean
}

function PipVideo({ view }: { view: CameraView }) {
  const hasVideo = Boolean(view.stream?.getVideoTracks().length) && view.cameraOn
  if (!hasVideo) {
    return (
      <div className="flex size-full items-center justify-center bg-gradient-to-br from-white/[0.08] to-black/60">
        <PlayerAvatar avatar={view.participant.avatar} tag={view.participant.tag} className="size-9 rounded-xl text-xs" />
      </div>
    )
  }
  return <CallVideo stream={view.stream} muted={view.local} mirrored={view.mirrored} />
}

function FloatingPip({
  view,
  label,
  micOn,
  onTap,
  tapHint,
  defaultClass,
}: {
  view: CameraView
  label: string
  micOn: boolean
  onTap?: () => void
  tapHint?: string
  defaultClass?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)

  const clamp = (x: number, y: number) => {
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent) return { x, y }
    return {
      x: Math.min(Math.max(0, x), Math.max(0, parent.clientWidth - el.offsetWidth)),
      y: Math.min(Math.max(0, y), Math.max(0, parent.clientHeight - el.offsetHeight)),
    }
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const el = ref.current
    if (!el) return
    try {
      el.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture can fail on some browsers; dragging still works while over the element.
    }
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: el.offsetLeft,
      originY: el.offsetTop,
      moved: false,
    }
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current
    if (!active || active.pointerId !== event.pointerId) return
    const dx = event.clientX - active.startX
    const dy = event.clientY - active.startY
    if (!active.moved && Math.hypot(dx, dy) < 6) return
    active.moved = true
    setPosition(clamp(active.originX + dx, active.originY + dy))
  }

  const endDrag = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const active = drag.current
    if (!active || active.pointerId !== event.pointerId) return
    drag.current = null
    if (!active.moved && !cancelled) onTap?.()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onTap?.()
    }
  }

  return (
    <div
      ref={ref}
      role={onTap ? 'button' : 'group'}
      tabIndex={0}
      aria-label={tapHint ? `${label}. ${tapHint}` : label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endDrag(event)}
      onPointerCancel={(event) => endDrag(event, true)}
      onKeyDown={onKeyDown}
      style={position ? { left: position.x, top: position.y } : undefined}
      className={cn(
        'absolute z-20 w-24 touch-none overflow-hidden rounded-2xl border-2 border-cyan-300/80 bg-black/70 shadow-[0_0_26px_-4px_rgba(34,211,238,0.85)] sm:w-32',
        position ? '' : (defaultClass ?? 'top-3 right-3'),
        onTap && 'cursor-pointer active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
      )}
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden">
        <PipVideo view={view} />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/90 to-transparent px-2 pb-1.5 pt-5">
        <span className="truncate text-[10px] font-bold text-white">{label}</span>
        {tapHint ? (
          <ArrowLeftRight className="size-3 shrink-0 text-cyan-200" aria-label={tapHint} />
        ) : micOn ? (
          <Mic className="size-3 shrink-0 text-cyan-300" aria-label="Microphone on" />
        ) : (
          <MicOff className="size-3 shrink-0 text-red-400" aria-label="Muted" />
        )}
      </div>
    </div>
  )
}

/** Full-screen Orbit private call (FaceTime style) rendered inside the Orbit chat panel while a call is joined. */
export function OrbitCallPanel({
  thread,
  call,
  viewerId,
  onEnded,
  onInvite,
}: {
  thread: OrbitThread
  call: OrbitCall
  viewerId: string
  onEnded: () => void
  /** Sends the existing thread invite message from the call control bar. */
  onInvite?: () => Promise<void> | void
}) {
  const isHost = call.hostId === viewerId
  const { engine, state } = useOrbitCall(thread.id, call.id, viewerId, isHost, onEnded)
  const canShareScreen = useSyncExternalStore(noopSubscribe, () => screenShareSupport().supported, () => false)

  // 1-on-1 FaceTime layout: the call initiator (host) is the main video by default; the other person floats
  // in a small draggable window. Tapping that window swaps the two on THIS screen only.
  const [primarySide, setPrimarySide] = useState<'host' | 'guest'>('host')
  // 'auto' shows the shared screen as soon as one starts; 'camera' and 'screen' are the manual choices.
  const [presentation, setPresentation] = useState<'auto' | 'camera' | 'screen'>('auto')

  const avatarSessionRef = useRef<LiveAvatarSession | null>(null)
  const avatarVideoRef = useRef<HTMLVideoElement | null>(null)
  const avatarHistoryRef = useRef<AvatarTurn[]>([])
  const [avatarLive, setAvatarLive] = useState(false)
  const [avatarConnecting, setAvatarConnecting] = useState(false)
  const [avatarReady, setAvatarReady] = useState(false)
  const [avatarStatus, setAvatarStatus] = useState('')
  const [avatarReply, setAvatarReply] = useState('')
  const [avatarQuestion, setAvatarQuestion] = useState('')
  const [avatarAsking, setAvatarAsking] = useState(false)

  const stopAvatar = useCallback(async () => {
    const session = avatarSessionRef.current
    avatarSessionRef.current = null
    if (session) await session.stop().catch(() => undefined)
    setAvatarLive(false)
    setAvatarConnecting(false)
    setAvatarReady(false)
    setAvatarStatus('')
  }, [])

  // The avatar stops when the panel closes (call ended, left or hung up).
  useEffect(() => {
    return () => {
      const session = avatarSessionRef.current
      avatarSessionRef.current = null
      if (session) void session.stop().catch(() => undefined)
    }
  }, [])

  // Attach the avatar stream once the video element is on screen.
  useEffect(() => {
    const session = avatarSessionRef.current
    const video = avatarVideoRef.current
    if (!avatarReady || !avatarLive || !session || !video) return
    session.attach(video)
    void video.play().catch(() => undefined)
  }, [avatarReady, avatarLive])

  const toggleAvatar = async () => {
    if (avatarLive || avatarConnecting) {
      await stopAvatar()
      return
    }

    setAvatarConnecting(true)
    setAvatarStatus('Connecting Alien AI avatar…')
    try {
      const res = await fetch(`/api/orbit/${encodeURIComponent(thread.id)}/call/avatar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'token' }),
      })
      const data = (await res.json().catch(() => null)) as { sessionToken?: string; error?: string } | null
      if (!res.ok || !data?.sessionToken) throw new Error(data?.error || `Could not start the avatar (${res.status}).`)

      const session = new LiveAvatarSession(data.sessionToken, {
        autoKeepAlive: true,
        voiceChat: { defaultMuted: true },
      })
      avatarSessionRef.current = session

      session.on(SessionEvent.SESSION_STREAM_READY, () => {
        if (avatarSessionRef.current !== session) return
        setAvatarReady(true)
        setAvatarLive(true)
        setAvatarConnecting(false)
        setAvatarStatus('Alien AI is live. Ask a question below.')
      })
      session.on(SessionEvent.SESSION_DISCONNECTED, () => {
        if (avatarSessionRef.current !== session) return
        avatarSessionRef.current = null
        setAvatarLive(false)
        setAvatarConnecting(false)
        setAvatarReady(false)
        setAvatarStatus('The avatar disconnected.')
      })

      await session.start()
    } catch (err) {
      const session = avatarSessionRef.current
      avatarSessionRef.current = null
      if (session) await session.stop().catch(() => undefined)
      setAvatarLive(false)
      setAvatarConnecting(false)
      setAvatarReady(false)
      setAvatarStatus(err instanceof Error ? err.message : 'Could not start the avatar.')
    }
  }

  const askAvatar = async (e: React.FormEvent) => {
    e.preventDefault()
    const question = avatarQuestion.trim()
    if (!question || avatarAsking || !avatarLive) return
    setAvatarQuestion('')
    setAvatarAsking(true)
    setAvatarReply('')
    try {
      const res = await fetch(`/api/orbit/${encodeURIComponent(thread.id)}/call/avatar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'ask', question, history: avatarHistoryRef.current }),
      })
      const data = (await res.json().catch(() => null)) as { reply?: string; error?: string } | null
      if (!res.ok || !data?.reply) throw new Error(data?.error || `The avatar could not answer (${res.status}).`)
      const reply = data.reply
      const nextHistory: AvatarTurn[] = [
        ...avatarHistoryRef.current,
        { role: 'user', content: question },
        { role: 'assistant', content: reply.slice(0, 1000) },
      ]
      avatarHistoryRef.current = nextHistory.slice(-8)
      setAvatarReply(reply)
      const spoken = spokenText(reply)
      if (spoken) avatarSessionRef.current?.repeat(spoken)
    } catch (err) {
      setAvatarStatus(err instanceof Error ? err.message : 'The avatar could not answer.')
    } finally {
      setAvatarAsking(false)
    }
  }

  const hangUp = async () => {
    await stopAvatar()
    await engine.hangUp()
  }

  const toggleScreenShare = () => {
    if (state.sharingScreen) engine.stopScreenShare()
    else void engine.startScreenShare()
  }

  const me = call.participants.find((p) => p.userId === viewerId)
  const joined = call.participants.filter((p) => p.state === 'joined')
  const remotes = joined.filter((p) => p.userId !== viewerId)
  const ringing = call.participants.filter((p) => p.state === 'ringing')
  const hasVideo = Boolean(state.localStream?.getVideoTracks().length)
  const showLocalVideo = state.cameraOn && hasVideo && state.localStream

  const remote = remotes.length === 1 ? remotes[0] : undefined
  const isOneOnOne = joined.length === 2 && Boolean(remote)
  const avatarShown = avatarConnecting || avatarLive

  const selfView: CameraView | null = me
    ? {
        participant: { ...me, tag: me.tag || 'You' },
        stream: state.localStream,
        local: true,
        mirrored: state.facing === 'user',
        micOn: state.micOn,
        cameraOn: state.cameraOn,
        connecting: false,
      }
    : null
  const remoteView: CameraView | null = remote
    ? {
        participant: remote,
        stream: state.remotes[remote.userId]?.camera,
        local: false,
        mirrored: false,
        micOn: remote.micOn,
        cameraOn: remote.cameraOn,
        connecting: !state.remotes[remote.userId]?.camera && remote.cameraOn,
      }
    : null

  // In a 1-on-1 call the host (the person who started the call) is the main view unless this viewer swaps.
  const viewerIsHost = call.hostId === viewerId || !call.participants.some((p) => p.userId === call.hostId)
  const hostView = viewerIsHost ? selfView : remoteView
  const guestView = viewerIsHost ? remoteView : selfView
  const primaryView = primarySide === 'host' ? hostView : guestView
  const pipView = primarySide === 'host' ? guestView : hostView

  const remoteScreens = Object.entries(state.remotes)
    .map(([id, feed]) => ({ feed, participant: joined.find((p) => p.userId === id) }))
    .filter((entry) => Boolean(entry.feed.screen))
  const remoteScreen = remoteScreens[0]
  const screenStream = remoteScreen?.feed.screen ?? state.localScreen ?? null
  const hasScreen = Boolean(screenStream)
  const showScreen = hasScreen && presentation !== 'camera'
  const screenIsLocal = Boolean(state.localScreen) && screenStream === state.localScreen
  const screenOwner = remoteScreen?.participant?.tag ?? (screenIsLocal ? 'You' : 'Participant')

  const gridCols = remotes.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
  const callTitle = thread.kind === 'dm' ? 'Orbit · Private call' : `Orbit · ${thread.title}`

  return (
    <div
      className="relative isolate flex h-[34rem] max-h-full min-h-[26rem] flex-col overflow-hidden bg-[#070a18] text-white max-sm:fixed max-sm:inset-0 max-sm:z-[70] max-sm:h-dvh max-sm:max-h-none max-sm:min-h-0"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at top, rgba(56,189,248,0.18), transparent 55%), radial-gradient(ellipse at bottom, rgba(168,85,247,0.24), transparent 60%)',
      }}
    >
      <header className="relative z-30 mx-3 mt-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 px-3 py-2.5 shadow-lg backdrop-blur-xl max-sm:mt-[calc(0.75rem+env(safe-area-inset-top))]">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#0b1024] ring-1 ring-cyan-300/40">
          <OrbitIcon className="size-5 text-cyan-300" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-center">
          <h2 className="truncate text-sm font-extrabold tracking-[0.12em] text-white uppercase">{callTitle}</h2>
          <p className="mt-0.5 flex items-center justify-center gap-2 text-[11px] text-zinc-200">
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300/40 bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-emerald-200 uppercase">
              <Lock className="size-2.5" aria-hidden />
              Encrypted
            </span>
            {call.status === 'ringing' ? (
              <span>{ringing.length > 0 ? `Ringing ${ringing.map((p) => p.tag).join(', ')}…` : 'Starting call…'}</span>
            ) : (
              <CallTimer startedAt={call.startedAt ?? call.createdAt} />
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleAvatar()}
          aria-pressed={avatarLive || avatarConnecting}
          aria-label={avatarLive || avatarConnecting ? 'Stop Alien AI avatar' : 'Start Alien AI avatar'}
          title={avatarLive || avatarConnecting ? 'Stop Alien AI avatar' : 'Start Alien AI avatar'}
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
            avatarLive || avatarConnecting
              ? 'bg-purple-500 text-white shadow-[0_0_18px_-4px_rgba(168,85,247,0.9)]'
              : 'bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20',
          )}
        >
          <Sparkles className="size-5" aria-hidden />
        </button>
      </header>

      {hasScreen ? (
        <div className="relative z-20 flex justify-center pt-2">
          <div role="group" aria-label="Call presentation" className="flex rounded-full border border-white/10 bg-black/45 p-0.5 text-[11px] font-semibold backdrop-blur-md">
            <button
              type="button"
              onClick={() => setPresentation('camera')}
              aria-pressed={!showScreen}
              className={cn(
                'rounded-full px-3 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                !showScreen ? 'bg-white text-black' : 'text-zinc-300 hover:text-white',
              )}
            >
              Cameras
            </button>
            <button
              type="button"
              onClick={() => setPresentation('screen')}
              aria-pressed={showScreen}
              className={cn(
                'rounded-full px-3 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                showScreen ? 'bg-white text-black' : 'text-zinc-300 hover:text-white',
              )}
            >
              Screen
            </button>
          </div>
        </div>
      ) : null}

      {state.error || state.notice ? (
        <div className="relative z-20 flex flex-col gap-1 px-3 pt-2">
          {state.error ? (
            <p role="alert" className="rounded-xl border border-red-400/30 bg-red-950/80 px-3 py-2 text-xs text-red-100 backdrop-blur-md">
              {state.error}
            </p>
          ) : null}
          {state.notice ? (
            <p role="status" className="rounded-xl border border-amber-400/30 bg-amber-950/70 px-3 py-2 text-xs text-amber-100 backdrop-blur-md">
              {state.notice}
            </p>
          ) : null}
        </div>
      ) : null}

      {state.sharingScreen ? (
        <p role="status" className="relative z-20 mx-3 mt-2 flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-100 backdrop-blur-md">
          <MonitorUp className="size-3.5 shrink-0" aria-hidden />
          You are sharing your screen. Voice and camera stay on.
        </p>
      ) : null}

      {isOneOnOne && primaryView && pipView ? (
        <div className="relative z-10 mt-2 min-h-0 flex-1 overflow-hidden bg-black/25">
          {showScreen && screenStream ? (
            <>
              <CallVideo stream={screenStream} muted={screenIsLocal} contain />
              {remoteView ? (
                <FloatingPip
                  view={remoteView}
                  label={remoteView.participant.tag}
                  micOn={remoteView.micOn}
                  tapHint="Switch to cameras"
                  onTap={() => {
                    setPrimarySide(remoteView === hostView ? 'host' : 'guest')
                    setPresentation('camera')
                  }}
                  defaultClass="top-3 right-3"
                />
              ) : null}
              {selfView ? (
                <FloatingPip
                  view={selfView}
                  label={`${selfView.participant.tag} (you)`}
                  micOn={selfView.micOn}
                  tapHint="Switch to cameras"
                  onTap={() => {
                    setPrimarySide(selfView === hostView ? 'host' : 'guest')
                    setPresentation('camera')
                  }}
                  defaultClass="top-3 left-3"
                />
              ) : null}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end p-3">
                <span className="inline-flex max-w-[75%] items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                  <span className="truncate">Shared screen · {screenOwner}</span>
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="size-full">
                {primaryView.stream && primaryView.cameraOn ? (
                  <CallVideo stream={primaryView.stream} muted={primaryView.local} mirrored={primaryView.mirrored} />
                ) : (
                  <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-white/[0.06] to-black/40 p-4 text-center">
                    <PlayerAvatar
                      avatar={primaryView.participant.avatar}
                      tag={primaryView.participant.tag}
                      className="size-20 rounded-3xl text-2xl"
                    />
                    <span className="text-base font-semibold text-white">
                      {primaryView.participant.tag}
                      {primaryView.local ? ' (you)' : ''}
                    </span>
                    {primaryView.connecting ? <span className="text-xs text-zinc-400">Connecting video…</span> : null}
                    {!primaryView.cameraOn ? <span className="text-xs text-zinc-400">Camera off</span> : null}
                  </div>
                )}
              </div>
              <FloatingPip
                view={pipView}
                label={pipView.participant.tag}
                micOn={pipView.micOn}
                tapHint="Tap to swap"
                onTap={() => setPrimarySide((side) => (side === 'host' ? 'guest' : 'host'))}
                defaultClass="top-3 right-3"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end p-3">
                <span className="inline-flex max-w-[75%] items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                  <span className="truncate">
                    {primaryView.participant.tag}
                    {primaryView.local ? ' (you)' : ''}
                  </span>
                  {primaryView.micOn ? (
                    <Mic className="size-3.5 shrink-0 text-cyan-300" aria-label="Microphone on" />
                  ) : (
                    <MicOff className="size-3.5 shrink-0 text-red-400" aria-label="Muted" />
                  )}
                </span>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          {showScreen && screenStream ? (
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-black">
              <CallVideo stream={screenStream} muted={screenIsLocal} contain />
              <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 backdrop-blur">
                <MonitorUp className="size-3" aria-hidden />
                Screen share · {screenOwner}
              </div>
            </div>
          ) : null}
          <div className={cn('grid gap-3', gridCols)}>
            {remotes.map((p) => (
              <Tile
                key={p.userId}
                participant={p}
                stream={state.remotes[p.userId]?.camera}
                micOn={p.micOn}
                cameraOn={p.cameraOn}
                connecting={!state.remotes[p.userId]?.camera && p.cameraOn}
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
      )}

      {avatarShown ? (
        <div className="relative z-20 mx-3 mt-2 aspect-video w-28 shrink-0 overflow-hidden rounded-xl border-2 border-purple-400/50 bg-black/70 shadow-[0_0_22px_-4px_rgba(168,85,247,0.8)]">
          {avatarLive ? (
            <video
              ref={avatarVideoRef}
              autoPlay
              playsInline
              aria-label="Alien AI live avatar"
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-purple-500/15 to-black/40 p-2 text-center">
              <Sparkles className="size-5 animate-pulse text-purple-300" aria-hidden />
              <span className="text-[10px] text-zinc-300">Connecting avatar…</span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/85 to-transparent px-2 pb-1 pt-3">
            <span className="truncate text-[10px] font-semibold text-purple-100">Alien AI</span>
            {avatarAsking ? <span className="text-[10px] text-zinc-300">· Thinking…</span> : null}
          </div>
        </div>
      ) : null}

      {avatarStatus || avatarLive ? (
        <div className="relative z-20 flex flex-col gap-2 px-3 pt-2">
          {avatarStatus ? (
            <p role="status" className="text-xs text-zinc-300">
              {avatarStatus}
            </p>
          ) : null}
          {avatarLive && avatarReply ? (
            <p className="max-h-12 overflow-hidden rounded-lg bg-purple-500/10 px-3 py-2 text-xs text-purple-100">{avatarReply}</p>
          ) : null}
          {avatarLive ? (
            <form onSubmit={askAvatar} className="flex gap-2">
              <label htmlFor="orbit-avatar-question" className="sr-only">
                Ask Alien AI
              </label>
              <input
                id="orbit-avatar-question"
                value={avatarQuestion}
                onChange={(e) => setAvatarQuestion(e.target.value)}
                maxLength={1000}
                placeholder="Ask Alien AI a question…"
                className="h-9 min-w-0 flex-1 rounded-full border border-white/15 bg-black/40 px-3 text-sm text-white placeholder:text-zinc-500 backdrop-blur-md"
              />
              <button
                type="submit"
                disabled={avatarAsking || !avatarQuestion.trim()}
                aria-label="Ask the avatar"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-purple-500/80 text-white hover:bg-purple-500 disabled:opacity-40"
              >
                <Send className="size-4" aria-hidden />
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      <footer className="relative z-30 mt-auto flex justify-center px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div
          role="toolbar"
          aria-label="Call controls"
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-2.5 shadow-2xl backdrop-blur-xl sm:gap-2.5 sm:px-4"
        >
          <button
            type="button"
            onClick={() => engine.toggleMic()}
            aria-pressed={!state.micOn}
            aria-label={state.micOn ? 'Mute microphone' : 'Unmute microphone'}
            className={cn(circleButton, state.micOn ? circleOn : circleAlert)}
          >
            {state.micOn ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => engine.toggleCamera()}
            aria-pressed={!state.cameraOn}
            aria-label={state.cameraOn ? 'Turn camera off' : 'Turn camera on'}
            className={cn(circleButton, state.cameraOn ? circleOn : circleAlert)}
          >
            {state.cameraOn ? <Video className="size-5" aria-hidden /> : <VideoOff className="size-5" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={toggleScreenShare}
            aria-pressed={state.sharingScreen}
            aria-label={state.sharingScreen ? 'Stop sharing screen' : 'Share screen'}
            title={
              canShareScreen
                ? state.sharingScreen
                  ? 'Stop sharing your screen'
                  : 'Share your screen'
                : (screenShareSupport().reason ?? 'Screen sharing is not available in this browser.')
            }
            className={cn(circleButton, state.sharingScreen ? circleOn : circleOff)}
          >
            <MonitorUp className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => void engine.flipCamera()}
            disabled={!hasVideo}
            aria-label={`Flip camera, currently ${state.facing === 'user' ? 'front' : 'rear'}`}
            className={cn(circleButton, circleOff)}
          >
            <RefreshCcw className="size-5" aria-hidden />
          </button>
          {onInvite ? (
            <button
              type="button"
              onClick={() => void onInvite()}
              aria-label="Invite someone to the chat"
              title="Invite someone to the chat"
              className={cn(circleButton, circleOff)}
            >
              <UserPlus className="size-5" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void hangUp()}
            aria-label="Hang up"
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_0_24px_-4px_rgba(239,68,68,0.95)] transition-colors hover:bg-red-400 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            <PhoneOff className="size-6" aria-hidden />
          </button>
        </div>
      </footer>
    </div>
  )
}
