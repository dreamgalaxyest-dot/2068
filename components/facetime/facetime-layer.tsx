'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneIncoming,
  PhoneOff,
  RefreshCcw,
  Settings,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { PlayerAvatar } from '@/components/player-avatar'
import { useDeepSpaceRingtone } from '@/components/orbit/use-deep-space-ringtone'
import { faceTimeController, type CallQuality, type FaceTimeState } from '@/components/facetime/facetime-controller'
import { useFaceTimeState } from '@/components/facetime/use-facetime'
import type { FriendCall, FriendCallPeer } from '@/lib/social/facetime-rules'
import { cn } from '@/lib/utils'

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function useCallTimer(startedAt: string | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!startedAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])
  if (!startedAt) return null
  const start = new Date(startedAt).getTime()
  if (!Number.isFinite(start)) return null
  return Math.max(0, Math.floor((now - start) / 1000))
}

function peerOf(call: FriendCall, viewerId: string | null): FriendCallPeer {
  return call.callerId === viewerId ? call.callee : call.caller
}

function VideoView({
  stream,
  muted,
  mirrored,
  speakerId,
  className,
  onClick,
}: {
  stream: MediaStream | null | undefined
  muted?: boolean
  mirrored?: boolean
  speakerId?: string | null
  className?: string
  onClick?: () => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.srcObject !== (stream ?? null)) el.srcObject = stream ?? null
    if (stream) void el.play().catch(() => undefined)
  }, [stream])
  useEffect(() => {
    const el = ref.current as (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> }) | null
    if (!el || !speakerId || typeof el.setSinkId !== 'function') return
    void el.setSinkId(speakerId).catch(() => undefined)
  }, [speakerId, stream])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      onClick={onClick}
      className={cn('size-full object-cover', className)}
      style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}

function QualityBars({ quality }: { quality: CallQuality }) {
  const active = quality === 'good' ? 3 : quality === 'fair' ? 2 : quality === 'poor' ? 1 : 0
  const color = quality === 'poor' ? 'bg-red-400' : quality === 'fair' ? 'bg-amber-300' : 'bg-emerald-400'
  return (
    <span
      className="inline-flex items-end gap-0.5"
      role="img"
      aria-label={`Connection quality: ${quality === 'unknown' ? 'checking' : quality}`}
      title={`Connection: ${quality}`}
    >
      {[1, 2, 3].map((bar) => (
        <span key={bar} className={cn('w-1 rounded-sm', bar === 1 ? 'h-1.5' : bar === 2 ? 'h-2.5' : 'h-3.5', bar <= active ? color : 'bg-white/25')} />
      ))}
    </span>
  )
}

const roundButton =
  'flex size-12 shrink-0 items-center justify-center rounded-full ring-1 ring-white/15 backdrop-blur-md transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-40 sm:size-14'
const buttonOn = 'bg-white/15 text-white hover:bg-white/25'
const buttonOff = 'bg-white/90 text-slate-900 hover:bg-white'
const buttonAlert = 'bg-red-500/25 text-red-100 ring-red-400/50 hover:bg-red-500/35'

function IncomingScreen({ call, viewerId }: { call: FriendCall; viewerId: string | null }) {
  const peer = peerOf(call, viewerId)
  const isVideo = call.kind === 'video'
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Incoming ${isVideo ? 'video' : 'voice'} call from ${peer.tag}`}
      className="fixed inset-0 z-[95] flex flex-col items-center justify-between overflow-hidden bg-[#050814] px-6 pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))] text-white"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 50% 18%, rgba(99,102,241,0.4), transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(34,211,238,0.22), transparent 60%)',
      }}
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold tracking-[0.16em] text-indigo-100 uppercase">
          <PhoneIncoming className="size-3.5" aria-hidden />
          DGE Friend FaceTime
        </span>
        <p className="text-sm text-indigo-100/80">{isVideo ? 'Incoming video call' : 'Incoming voice call'}</p>
      </div>

      <div className="relative flex flex-col items-center gap-5">
        <div className="relative grid place-items-center">
          <span className="absolute size-44 animate-ping rounded-full bg-indigo-400/20 sm:size-56" aria-hidden />
          <span className="absolute size-52 animate-pulse rounded-full border border-indigo-300/30 sm:size-64" aria-hidden />
          <div className="relative rounded-full p-1 ring-4 ring-indigo-300/30">
            <PlayerAvatar avatar={peer.avatar} tag={peer.tag} className="size-32 rounded-full text-4xl sm:size-40" />
          </div>
        </div>
        <div className="text-center">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">{peer.tag}</h2>
          <p className="mt-1 text-sm text-indigo-100/75">wants to {isVideo ? 'video chat' : 'talk'}</p>
        </div>
      </div>

      <div className="flex w-full max-w-sm items-start justify-center gap-16 sm:gap-24">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => void faceTimeController.declineIncoming()}
            aria-label="Decline call"
            className="flex size-16 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_0_28px_-4px_rgba(239,68,68,0.95)] transition-transform hover:bg-red-400 active:scale-95"
          >
            <PhoneOff className="size-7" aria-hidden />
          </button>
          <span className="text-xs font-semibold text-white/80">Decline</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => void faceTimeController.acceptIncoming()}
            aria-label="Accept call"
            className="flex size-16 animate-bounce items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_0_28px_-4px_rgba(16,185,129,0.95)] transition-transform hover:bg-emerald-400 active:scale-95"
          >
            {isVideo ? <Video className="size-7" aria-hidden /> : <Phone className="size-7" aria-hidden />}
          </button>
          <span className="text-xs font-semibold text-white/80">Accept</span>
        </div>
      </div>
    </div>
  )
}

function OutgoingScreen({ call, viewerId }: { call: FriendCall; viewerId: string | null }) {
  const peer = peerOf(call, viewerId)
  const isVideo = call.kind === 'video'
  const quality = 'unknown' as CallQuality
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Calling ${peer.tag}`}
      className="fixed inset-0 z-[95] flex flex-col items-center justify-between overflow-hidden bg-[#050814] px-6 pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))] text-white"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 50% 18%, rgba(99,102,241,0.35), transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(168,85,247,0.22), transparent 60%)',
      }}
    >
      <div className="flex flex-col items-center gap-1.5 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold tracking-[0.16em] text-indigo-100 uppercase">
          {isVideo ? <Video className="size-3.5" aria-hidden /> : <Phone className="size-3.5" aria-hidden />}
          DGE Friend FaceTime
        </span>
        <p className="flex items-center gap-2 text-sm text-indigo-100/80">
          Calling
          <span className="inline-flex gap-1" aria-hidden>
            {[0, 1, 2].map((dot) => (
              <span key={dot} className="size-1 animate-bounce rounded-full bg-indigo-200" style={{ animationDelay: `${dot * 140}ms` }} />
            ))}
          </span>
        </p>
      </div>

      <div className="flex flex-col items-center gap-5">
        <div className="relative grid place-items-center">
          <span className="absolute size-44 animate-pulse rounded-full bg-indigo-500/15 sm:size-56" aria-hidden />
          <div className="relative rounded-full p-1 ring-4 ring-indigo-300/20">
            <PlayerAvatar avatar={peer.avatar} tag={peer.tag} className="size-32 rounded-full text-4xl sm:size-40" />
          </div>
        </div>
        <div className="text-center">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">{peer.tag}</h2>
          <p className="mt-1 flex items-center justify-center gap-2 text-sm text-indigo-100/75">
            Ringing… <QualityBars quality={quality} />
          </p>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => faceTimeController.hangUp()}
          aria-label="Cancel call"
          className="flex size-16 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_0_28px_-4px_rgba(239,68,68,0.95)] transition-transform hover:bg-red-400 active:scale-95"
        >
          <PhoneOff className="size-7" aria-hidden />
        </button>
        <span className="text-xs font-semibold text-white/80">Cancel</span>
      </div>
    </div>
  )
}

function ActiveScreen({ state }: { state: FaceTimeState }) {
  const call = state.call
  const rootRef = useRef<HTMLDivElement>(null)
  const [showDevices, setShowDevices] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const peer = call ? peerOf(call, state.viewerId) : null
  const isVideo = call?.kind === 'video'
  const connected = Boolean(call?.connectedAt)
  const seconds = useCallTimer(connected ? (call?.connectedAt ?? call?.acceptedAt ?? null) : null)

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = () => {
    const el = rootRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void el.requestFullscreen?.().catch(() => undefined)
  }

  if (!call || !peer) return null

  const remoteTracks = state.remoteStream?.getVideoTracks() ?? []
  const showRemoteVideo = isVideo && state.remoteStream && remoteTracks.length > 0 && peer.cameraOn
  const localTracks = state.localStream?.getVideoTracks() ?? []
  const showLocalVideo = isVideo && state.cameraOn && localTracks.length > 0 && state.localStream
  const statusLabel = state.reconnecting
    ? 'Reconnecting…'
    : !state.mediaReady
      ? 'Starting your camera…'
      : !connected || (isVideo && peer.cameraOn && !showRemoteVideo)
        ? 'Connecting…'
        : null

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`FaceTime call with ${peer.tag}`}
      className="fixed inset-0 z-[95] flex flex-col overflow-hidden bg-[#04060f] text-white"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 50% 20%, rgba(79,70,229,0.32), transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(14,116,144,0.3), transparent 60%)',
      }}
    >
      {/* Voice calls and camera-off calls still need a media element to play the friend's audio. */}
      {!showRemoteVideo && state.remoteStream ? (
        <VideoView
          stream={state.remoteStream}
          muted={state.speakerMuted}
          speakerId={state.speakerId}
          className="pointer-events-none absolute h-px w-px opacity-0"
        />
      ) : null}
      {showRemoteVideo ? (
        <div className="absolute inset-0">
          <VideoView stream={state.remoteStream} muted={state.speakerMuted} speakerId={state.speakerId} className="object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/80" aria-hidden />
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="relative grid place-items-center">
            <span className="absolute size-48 animate-pulse rounded-full bg-indigo-500/10" aria-hidden />
            <div className="rounded-full p-1 ring-2 ring-white/15">
              <PlayerAvatar avatar={peer.avatar} tag={peer.tag} className="size-32 rounded-full text-4xl sm:size-44" />
            </div>
          </div>
          <div>
            <h2 className="font-heading text-2xl font-semibold sm:text-3xl">{peer.tag}</h2>
            {isVideo && !peer.cameraOn ? <p className="mt-1 text-sm text-white/60">Camera is off</p> : null}
            {!isVideo ? <p className="mt-1 text-sm text-white/60">Voice call</p> : null}
          </div>
        </div>
      )}

      <header className="relative z-20 flex items-center gap-3 px-4 pt-[calc(0.9rem+env(safe-area-inset-top))]">
        <PlayerAvatar avatar={peer.avatar} tag={peer.tag} className="size-10 shrink-0 rounded-full text-sm ring-2 ring-white/20" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold sm:text-base">{peer.tag}</p>
          <p className="flex items-center gap-2 text-[11px] text-white/75 sm:text-xs">
            {statusLabel ? (
              <span className="animate-pulse">{statusLabel}</span>
            ) : (
              <span className="tabular-nums">{seconds !== null ? formatDuration(seconds) : 'Connected'}</span>
            )}
            <QualityBars quality={state.quality} />
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-emerald-200 uppercase">
              <Lock className="size-2.5" aria-hidden />
              Encrypted
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 backdrop-blur hover:bg-white/20"
        >
          {fullscreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
        </button>
      </header>

      {state.call?.status === 'connected' || state.mediaReady ? (
        <div className="pointer-events-none relative z-20 flex flex-col items-center gap-2 px-4 pt-2">
          {state.error ? (
            <p role="alert" className="pointer-events-auto rounded-xl border border-red-400/30 bg-red-950/80 px-3 py-1.5 text-xs text-red-100 backdrop-blur">
              {state.error}
            </p>
          ) : null}
          {state.notice ? (
            <p role="status" className="pointer-events-auto max-w-sm rounded-xl border border-amber-400/25 bg-amber-950/70 px-3 py-1.5 text-center text-xs text-amber-100 backdrop-blur">
              {state.notice}
            </p>
          ) : null}
        </div>
      ) : null}

      {isVideo ? (
        <div className="absolute top-[calc(4.6rem+env(safe-area-inset-top))] right-4 z-30 w-24 overflow-hidden rounded-2xl border-2 border-white/25 bg-black/70 shadow-[0_8px_30px_rgba(0,0,0,0.5)] sm:w-36">
          <div className="relative aspect-[3/4] w-full">
            {showLocalVideo ? (
              <VideoView stream={state.localStream} muted mirrored={state.facing === 'user'} />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-indigo-500/20 to-black/60 p-2 text-center">
                <PlayerAvatar avatar="" tag="You" className="size-9 rounded-full text-xs" />
                <span className="text-[10px] text-white/70">{state.mediaReady ? 'Camera off' : 'Starting camera…'}</span>
              </div>
            )}
            {state.reconnecting ? (
              <span className="absolute inset-x-0 bottom-0 bg-black/70 py-1 text-center text-[9px] font-semibold text-amber-200">Reconnecting…</span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="relative z-20 mt-auto flex flex-col items-center gap-3 px-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {showDevices ? (
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-black/70 p-3 text-left backdrop-blur-xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold tracking-wide text-white/80 uppercase">Devices</span>
              <button type="button" onClick={() => setShowDevices(false)} aria-label="Close device options" className="rounded-full p-1 text-white/70 hover:text-white">
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {state.microphones.length > 0 ? (
                <label className="flex flex-col gap-1 text-[11px] text-white/70">
                  Microphone
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) faceTimeController.switchMicrophone(e.target.value)
                    }}
                    className="h-9 rounded-lg border border-white/15 bg-[#0b1020] px-2 text-xs text-white"
                  >
                    <option value="">Choose a microphone…</option>
                    {state.microphones.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {isVideo && state.cameras.length > 0 ? (
                <label className="flex flex-col gap-1 text-[11px] text-white/70">
                  Camera
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) faceTimeController.switchCamera(e.target.value)
                    }}
                    className="h-9 rounded-lg border border-white/15 bg-[#0b1020] px-2 text-xs text-white"
                  >
                    <option value="">Choose a camera…</option>
                    {state.cameras.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {state.speakers.length > 0 ? (
                <label className="flex flex-col gap-1 text-[11px] text-white/70">
                  Speaker
                  <select
                    value={state.speakerId ?? ''}
                    onChange={(e) => faceTimeController.setSpeaker(e.target.value || null)}
                    className="h-9 rounded-lg border border-white/15 bg-[#0b1020] px-2 text-xs text-white"
                  >
                    <option value="">System default</option>
                    {state.speakers.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-[11px] text-white/50">Speaker choice is not available in this browser. Use your device volume buttons.</p>
              )}
            </div>
          </div>
        ) : null}

        <div
          role="toolbar"
          aria-label="FaceTime controls"
          className="flex max-w-full items-center justify-center gap-2 overflow-x-auto rounded-full border border-white/10 bg-black/35 px-2.5 py-2 backdrop-blur-xl sm:gap-3 sm:px-4 sm:py-2.5"
        >
          <button
            type="button"
            onClick={() => faceTimeController.toggleMic()}
            aria-pressed={!state.micOn}
            aria-label={state.micOn ? 'Mute microphone' : 'Unmute microphone'}
            title={state.micOn ? 'Mute' : 'Unmute'}
            className={cn(roundButton, state.micOn ? buttonOn : buttonOff)}
          >
            {state.micOn ? <Mic className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
          </button>
          {isVideo ? (
            <button
              type="button"
              onClick={() => faceTimeController.toggleCamera()}
              aria-pressed={!state.cameraOn}
              aria-label={state.cameraOn ? 'Turn camera off' : 'Turn camera on'}
              title={state.cameraOn ? 'Camera off' : 'Camera on'}
              className={cn(roundButton, state.cameraOn ? buttonOn : buttonOff)}
            >
              {state.cameraOn ? <Video className="size-5" aria-hidden /> : <VideoOff className="size-5" aria-hidden />}
            </button>
          ) : null}
          {isVideo ? (
            <button
              type="button"
              onClick={() => faceTimeController.flipCamera()}
              disabled={!state.cameraOn || localTracks.length === 0}
              aria-label={`Flip camera, currently ${state.facing === 'user' ? 'front' : 'rear'}`}
              title="Flip camera"
              className={cn(roundButton, buttonOn)}
            >
              <RefreshCcw className="size-5" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => faceTimeController.toggleSpeakerMuted()}
            aria-pressed={state.speakerMuted}
            aria-label={state.speakerMuted ? 'Turn speaker on' : 'Turn speaker off'}
            title={state.speakerMuted ? 'Speaker off' : 'Speaker on'}
            className={cn(roundButton, state.speakerMuted ? buttonAlert : buttonOn)}
          >
            {state.speakerMuted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => setShowDevices((v) => !v)}
            aria-pressed={showDevices}
            aria-label="Audio and camera devices"
            title="Devices"
            className={cn(roundButton, showDevices ? buttonOff : buttonOn)}
          >
            <Settings className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => faceTimeController.minimize()}
            aria-label="Minimize call"
            title="Minimize"
            className={cn(roundButton, buttonOn)}
          >
            <Minimize2 className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => faceTimeController.hangUp()}
            aria-label="End call"
            title="End call"
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_0_24px_-4px_rgba(239,68,68,0.95)] transition-colors hover:bg-red-400 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:size-16"
          >
            <PhoneOff className="size-6" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  )
}

function MinimizedWindow({ state }: { state: FaceTimeState }) {
  const call = state.call
  const seconds = useCallTimer(call ? (call.connectedAt ?? call.acceptedAt ?? null) : null)
  if (!call) return null
  const peer = peerOf(call, state.viewerId)
  const isVideo = call.kind === 'video'
  const showRemoteVideo = isVideo && state.remoteStream && (state.remoteStream.getVideoTracks().length > 0) && peer.cameraOn
  return (
    <div
      role="region"
      aria-label={`Minimized FaceTime call with ${peer.tag}`}
      className="fixed right-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[85] w-32 overflow-hidden rounded-2xl border border-white/20 bg-black shadow-[0_18px_50px_rgba(0,0,0,0.65)] sm:w-44"
    >
      <div className="relative aspect-[3/4] w-full bg-[#070b1c]">
        {!showRemoteVideo && state.remoteStream ? (
          <VideoView
            stream={state.remoteStream}
            muted={state.speakerMuted}
            speakerId={state.speakerId}
            className="pointer-events-none absolute h-px w-px opacity-0"
          />
        ) : null}
        {showRemoteVideo ? (
          <VideoView stream={state.remoteStream} muted={state.speakerMuted} speakerId={state.speakerId} className="object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-indigo-500/25 to-black/70 p-2 text-center">
            <PlayerAvatar avatar={peer.avatar} tag={peer.tag} className="size-12 rounded-full text-sm" />
            <span className="max-w-full truncate text-[11px] font-semibold text-white">{peer.tag}</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/90 to-transparent px-1.5 pt-6 pb-1.5">
          <span className="truncate text-[10px] font-semibold text-white tabular-nums">
            {seconds !== null ? formatDuration(seconds) : 'Ringing…'}
          </span>
          {!state.micOn ? <MicOff className="size-3 shrink-0 text-red-400" aria-label="Muted" /> : null}
        </div>
        <button
          type="button"
          onClick={() => faceTimeController.restore()}
          className="absolute inset-0"
          aria-label={`Return to FaceTime call with ${peer.tag}`}
        />
        <div className="absolute top-1.5 right-1.5 flex gap-1">
          <button
            type="button"
            onClick={() => faceTimeController.restore()}
            aria-label="Return to call"
            title="Return to call"
            className="flex size-7 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/20 backdrop-blur hover:bg-black/85"
          >
            <Maximize2 className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => faceTimeController.hangUp()}
            aria-label="End call"
            title="End call"
            className="flex size-7 items-center justify-center rounded-full bg-red-500 text-white hover:bg-red-400"
          >
            <PhoneOff className="size-3.5" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  )
}

function EndedOverlay({ state }: { state: FaceTimeState }) {
  const ended = state.ended
  if (!ended) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[95] grid place-items-center bg-[#04060f]/95 px-6 backdrop-blur"
    >
      <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/10 bg-white/5 px-8 py-7 text-center text-white shadow-2xl">
        <PlayerAvatar avatar={ended.peer.avatar} tag={ended.peer.tag} className="size-20 rounded-full text-2xl" />
        <p className="font-heading text-lg font-semibold">{ended.peer.tag}</p>
        <p className="text-sm text-white/75">{ended.label}</p>
        {ended.durationSeconds > 0 ? <p className="text-xs text-white/50 tabular-nums">{formatDuration(ended.durationSeconds)}</p> : null}
      </div>
    </div>
  )
}

/** Global FaceTime UI: incoming ring, outgoing call, active call, minimized window and ended notice. */
export function FaceTimeLayer() {
  const state = useFaceTimeState()
  const ringing = state.phase === 'ringing' || Boolean(state.incoming && state.phase === 'idle')
  useDeepSpaceRingtone(ringing)

  const showIncoming = Boolean(state.incoming) && state.phase === 'idle'
  const showOutgoing = state.phase === 'ringing' && Boolean(state.call)
  const showActive = state.phase === 'active' && Boolean(state.call) && !state.minimized
  const showMinimized = state.phase === 'active' && Boolean(state.call) && state.minimized
  const showEnded = state.phase === 'ended' && Boolean(state.ended)

  return (
    <>
      {showIncoming && state.incoming ? <IncomingScreen call={state.incoming} viewerId={state.viewerId} /> : null}
      {showOutgoing && state.call ? <OutgoingScreen call={state.call} viewerId={state.viewerId} /> : null}
      {showActive ? <ActiveScreen state={state} /> : null}
      {showMinimized ? <MinimizedWindow state={state} /> : null}
      {showEnded ? <EndedOverlay state={state} /> : null}
      {state.toast ? (
        <button
          type="button"
          onClick={() => faceTimeController.clearToast()}
          role="status"
          aria-live="polite"
          className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 z-[110] -translate-x-1/2 rounded-full border border-white/15 bg-black/85 px-4 py-2 text-sm text-white shadow-xl backdrop-blur"
        >
          {state.toast}
        </button>
      ) : null}
    </>
  )
}
