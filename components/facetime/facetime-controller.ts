'use client'

import type {
  CallKind,
  FriendCall,
  FriendCallPeer,
  FriendCallSettings,
  FriendCallSignal,
} from '@/lib/social/facetime-rules'

export type CallQuality = 'good' | 'fair' | 'poor' | 'unknown'
export type FaceTimePhase = 'idle' | 'ringing' | 'active' | 'ended'
export type DeviceOption = { deviceId: string; label: string }

export type FaceTimeEnded = { peer: FriendCallPeer; kind: CallKind; label: string; durationSeconds: number }

export type FaceTimeState = {
  viewerId: string | null
  incoming: FriendCall | null
  call: FriendCall | null
  phase: FaceTimePhase
  minimized: boolean
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  micOn: boolean
  cameraOn: boolean
  facing: 'user' | 'environment'
  speakerMuted: boolean
  speakerId: string | null
  cameras: DeviceOption[]
  microphones: DeviceOption[]
  speakers: DeviceOption[]
  quality: CallQuality
  reconnecting: boolean
  mediaReady: boolean
  notice: string | null
  error: string | null
  toast: string | null
  ended: FaceTimeEnded | null
  settings: FriendCallSettings
}

const DEFAULT_SETTINGS: FriendCallSettings = { dnd: false, allowVideo: true, allowAudio: true }

const INITIAL: FaceTimeState = {
  viewerId: null,
  incoming: null,
  call: null,
  phase: 'idle',
  minimized: false,
  localStream: null,
  remoteStream: null,
  micOn: true,
  cameraOn: true,
  facing: 'user',
  speakerMuted: false,
  speakerId: null,
  cameras: [],
  microphones: [],
  speakers: [],
  quality: 'unknown',
  reconnecting: false,
  mediaReady: false,
  notice: null,
  error: null,
  toast: null,
  ended: null,
  settings: DEFAULT_SETTINGS,
}

const FALLBACK_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]
const STATE_POLL_MS = 2500
const CALL_POLL_MS = 600
const QUALITY_POLL_MS = 3000
const ENDED_SCREEN_MS = 2600
const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
}
const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: 'user' },
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 },
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function otherPeer(call: FriendCall, viewerId: string): FriendCallPeer {
  return call.callerId === viewerId ? call.callee : call.caller
}

function endedLabel(call: FriendCall, viewerId: string): string {
  const outgoing = call.callerId === viewerId
  if (call.status === 'declined') return outgoing ? 'Call declined' : 'Call ended'
  if (call.status === 'missed') return outgoing ? 'No answer' : 'Missed call'
  if (call.status === 'failed') return 'Call failed'
  if (call.endReason === 'cancelled') return outgoing ? 'Call cancelled' : 'Missed call'
  if (call.endReason === 'connection_lost') return 'Connection lost'
  return 'Call ended'
}

function mediaErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera and microphone permission was blocked. Allow access in your browser settings and try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera or microphone was found on this device.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The camera or microphone is busy in another app. Close it and try again.'
  return 'Could not start your camera or microphone.'
}

function toDeviceOptions(devices: MediaDeviceInfo[], fallback: string): DeviceOption[] {
  return devices.map((d, index) => ({ deviceId: d.deviceId, label: d.label || `${fallback} ${index + 1}` }))
}

type SessionPatch = Partial<FaceTimeState>

/**
 * One live FaceTime call in this browser tab: media capture, perfect-negotiation WebRTC to the friend,
 * short-poll signaling, media controls, connection quality and cleanup. Independent of Orbit and matches.
 */
class FriendCallSession {
  call: FriendCall
  private readonly id: string
  private readonly viewerId: string
  private readonly kind: CallKind
  private readonly peerId: string
  private readonly polite: boolean
  private cursor = 0
  private stopped = false
  private failures = 0
  private pc: RTCPeerConnection | null = null
  private iceServers: RTCIceServer[] = FALLBACK_ICE
  private makingOffer = false
  private ignoreOffer = false
  private queue: Promise<void> = Promise.resolve()
  private pendingIce: RTCIceCandidateInit[] = []
  private senders = new Map<MediaStreamTrack, RTCRtpSender>()
  private mediaStarting = false
  private mediaStarted = false
  private connectSent = false
  private qualityTimer: number | null = null
  private reconnectTimer: number | null = null

  localStream: MediaStream | null = null
  remoteStream: MediaStream | null = null
  micOn = true
  cameraOn = true
  facing: 'user' | 'environment' = 'user'
  quality: CallQuality = 'unknown'
  reconnecting = false
  notice: string | null = null
  error: string | null = null
  cameras: DeviceOption[] = []
  microphones: DeviceOption[] = []
  speakers: DeviceOption[] = []

  constructor(
    private readonly viewer: string,
    call: FriendCall,
    private readonly onUpdate: (patch: SessionPatch) => void,
    private readonly onEnded: (ended: FaceTimeEnded) => void,
  ) {
    this.viewerId = viewer
    this.call = call
    this.id = call.id
    this.kind = call.kind
    this.peerId = otherPeer(call, viewer).userId
    this.polite = viewer < this.peerId
    const me = call.callerId === viewer ? call.caller : call.callee
    this.micOn = me.micOn
    this.cameraOn = call.kind === 'video' ? me.cameraOn : false
  }

  private emit() {
    this.onUpdate({
      call: this.call,
      phase: this.call.status === 'ringing' ? 'ringing' : 'active',
      localStream: this.localStream,
      remoteStream: this.remoteStream,
      micOn: this.micOn,
      cameraOn: this.cameraOn,
      facing: this.facing,
      cameras: this.cameras,
      microphones: this.microphones,
      speakers: this.speakers,
      quality: this.quality,
      reconnecting: this.reconnecting,
      mediaReady: this.mediaStarted,
      notice: this.notice,
      error: this.error,
    })
  }

  async start() {
    try {
      const res = await fetch('/api/live/ice', { cache: 'no-store' })
      if (res.ok) {
        const data = (await res.json()) as { iceServers?: RTCIceServer[] }
        if (Array.isArray(data.iceServers) && data.iceServers.length) this.iceServers = data.iceServers
      }
    } catch {
      // Keep the public STUN fallback.
    }
    if (this.stopped) return
    // Signaling is only allowed after the callee accepts, so the peer connection waits for that.
    if (this.call.status !== 'ringing') this.ensureLink()
    if (this.call.callerId === this.viewerId || this.call.status !== 'ringing') void this.openMedia()
    this.emit()
    void this.loop()
  }

  /* ---------- Server sync ---------- */

  private async loop() {
    while (!this.stopped) {
      let alive = false
      try {
        alive = await this.tick()
        this.failures = 0
      } catch {
        this.failures += 1
        if (this.failures >= 4 && !this.stopped) {
          this.reconnecting = true
          this.notice = 'Connection is unstable. Retrying…'
          this.emit()
        }
        if (this.failures >= 12) {
          this.finish('Connection lost')
          return
        }
      }
      if (!alive || this.stopped) return
      await sleep(CALL_POLL_MS)
    }
  }

  private async tick(): Promise<boolean> {
    const res = await fetch(`/api/facetime/calls/${encodeURIComponent(this.id)}?after=${this.cursor}`, { cache: 'no-store' })
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      this.finish('Call ended')
      return false
    }
    if (!res.ok) throw new Error('poll failed')
    const data = (await res.json()) as { call?: FriendCall; signals?: FriendCallSignal[] }
    const call = data.call
    if (!call) {
      this.finish('Call ended')
      return false
    }
    this.call = call
    const terminal = call.status === 'declined' || call.status === 'missed' || call.status === 'ended' || call.status === 'failed'
    if (terminal) {
      this.finish(endedLabel(call, this.viewerId), call)
      return false
    }

    const answered = call.status === 'accepted' || call.status === 'connecting' || call.status === 'connected'
    if (answered) {
      if (!this.mediaStarted && !this.mediaStarting) void this.openMedia()
      this.ensureLink()
    }

    for (const signal of data.signals ?? []) {
      if (signal.id > this.cursor) this.cursor = signal.id
      if (signal.from === this.peerId && answered) this.handleSignal(signal)
    }

    if (this.pc && this.pc.connectionState === 'connected') {
      if (this.reconnecting) {
        this.reconnecting = false
        this.notice = null
      }
      if (!this.connectSent && (call.status === 'accepted' || call.status === 'connecting')) {
        this.connectSent = true
        void this.post({ action: 'connect' })
      }
      this.startQualityMonitor()
    }
    this.emit()
    return true
  }

  private post(body: Record<string, unknown>, keepalive = false) {
    return fetch(`/api/facetime/calls/${encodeURIComponent(this.id)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive,
    }).catch(() => null)
  }

  /* ---------- Media ---------- */

  /** Watches a live local track so an OS interruption (phone call, app switch) triggers media recovery. */
  private watchTrack(track: MediaStreamTrack) {
    track.addEventListener('ended', () => {
      if (this.stopped) return
      this.notice = 'The system stopped your camera or microphone. Reconnecting media…'
      this.emit()
      window.setTimeout(() => void this.reacquireMedia(), 700)
    })
  }

  private async openMedia() {
    if (this.stopped || this.mediaStarted || this.mediaStarting) return
    this.mediaStarting = true
    this.error = null
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.failMedia('Camera and microphone are not available in this browser. Use a recent Chrome, Edge, Safari or Firefox.')
      return
    }
    let stream: MediaStream | null = null
    let cameraBlocked = false
    const audioOnly = async () => {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false })
      } catch {
        return null
      }
    }
    if (this.kind === 'audio') {
      stream = await audioOnly()
    } else {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: VIDEO_CONSTRAINTS })
      } catch (error) {
        cameraBlocked = true
        stream = await audioOnly()
        if (stream) this.notice = `Camera is unavailable (${mediaErrorMessage(error)}). You are on voice only.`
      }
    }
    if (this.stopped) {
      stream?.getTracks().forEach((t) => t.stop())
      return
    }
    if (!stream) {
      this.failMedia(mediaErrorMessage(cameraBlocked ? new Error('camera') : undefined))
      return
    }
    stream.getAudioTracks().forEach((t) => (t.enabled = this.micOn))
    stream.getVideoTracks().forEach((t) => (t.enabled = this.cameraOn))
    this.localStream = stream
    this.mediaStarted = true
    this.mediaStarting = false
    this.cameraOn = this.kind === 'video' && stream.getVideoTracks().length > 0 && this.cameraOn
    stream.getTracks().forEach((track) => this.watchTrack(track))
    // Ringing calls wait for accept before signaling; answered calls negotiate right away.
    if (this.call.status !== 'ringing') {
      this.ensureLink()
      this.attachLocal()
    }
    void this.refreshDevices()
    this.emit()
  }

  private failMedia(message: string) {
    this.mediaStarting = false
    this.error = message
    this.emit()
    void this.post({ action: 'fail' }, true)
    this.finish(message)
  }

  /** Re-captures camera/microphone after an OS interruption (phone call, app switch) and swaps the tracks. */
  private async reacquireMedia() {
    if (this.stopped || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return
    let fresh: MediaStream | null = null
    try {
      fresh = await navigator.mediaDevices.getUserMedia({
        audio: AUDIO_CONSTRAINTS,
        video: this.kind === 'video' ? VIDEO_CONSTRAINTS : false,
      })
    } catch {
      fresh = null
    }
    if (this.stopped) {
      fresh?.getTracks().forEach((t) => t.stop())
      return
    }
    if (!fresh) {
      this.notice = 'Camera or microphone is still unavailable. Rejoin the call if it does not recover.'
      this.emit()
      return
    }
    fresh.getAudioTracks().forEach((t) => (t.enabled = this.micOn))
    fresh.getVideoTracks().forEach((t) => (t.enabled = this.cameraOn))
    fresh.getTracks().forEach((track) => this.watchTrack(track))
    const oldTracks = this.localStream?.getTracks() ?? []
    for (const kind of ['audio', 'video'] as const) {
      const next = fresh.getTracks().find((t) => t.kind === kind)
      if (!next) continue
      const prev = oldTracks.find((t) => t.kind === kind)
      if (prev) {
        const sender = this.senders.get(prev)
        if (sender) {
          await sender.replaceTrack(next).catch(() => undefined)
          this.senders.delete(prev)
          this.senders.set(next, sender)
        }
        prev.stop()
      } else if (this.pc && this.pc.signalingState !== 'closed') {
        this.senders.set(next, this.pc.addTrack(next, fresh))
      }
    }
    for (const track of oldTracks) {
      if (fresh.getTracks().includes(track)) continue
      const sender = this.senders.get(track)
      if (sender && this.pc && this.pc.signalingState !== 'closed') {
        try {
          this.pc.removeTrack(sender)
        } catch {
          // Peer connection may be closing.
        }
      }
      this.senders.delete(track)
      track.stop()
    }
    this.localStream = fresh
    this.notice = 'Media restored.'
    this.emit()
  }

  private async refreshDevices() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      this.cameras = toDeviceOptions(devices.filter((d) => d.kind === 'videoinput'), 'Camera')
      this.microphones = toDeviceOptions(devices.filter((d) => d.kind === 'audioinput'), 'Microphone')
      this.speakers = toDeviceOptions(devices.filter((d) => d.kind === 'audiooutput'), 'Speaker')
      this.emit()
    } catch {
      // Device labels are optional.
    }
  }

  toggleMic() {
    this.micOn = !this.micOn
    this.localStream?.getAudioTracks().forEach((t) => (t.enabled = this.micOn))
    void this.post({ action: 'media', micOn: this.micOn })
    this.emit()
  }

  toggleCamera() {
    if (this.kind !== 'video') return
    const tracks = this.localStream?.getVideoTracks() ?? []
    if (tracks.length === 0) {
      if (this.mediaStarted) {
        this.notice = 'No camera is available on this call. You are on voice only.'
        this.emit()
      }
      return
    }
    this.cameraOn = !this.cameraOn
    tracks.forEach((t) => (t.enabled = this.cameraOn))
    void this.post({ action: 'media', cameraOn: this.cameraOn })
    this.emit()
  }

  private async replaceVideoTrack(track: MediaStreamTrack, facing?: 'user' | 'environment') {
    const stream = this.localStream
    const old = stream?.getVideoTracks()[0]
    if (!stream || !old) {
      track.stop()
      return false
    }
    const sender = this.senders.get(old)
    track.enabled = this.cameraOn
    if (sender) {
      await sender.replaceTrack(track).catch(() => undefined)
      this.senders.delete(old)
      this.senders.set(track, sender)
    } else if (this.pc && this.pc.signalingState !== 'closed') {
      this.senders.set(track, this.pc.addTrack(track, stream))
    }
    old.stop()
    stream.removeTrack(old)
    stream.addTrack(track)
    this.watchTrack(track)
    if (facing) this.facing = facing
    this.localStream = new MediaStream(stream.getTracks())
    this.emit()
    return true
  }

  async flipCamera() {
    if (this.kind !== 'video' || !this.localStream?.getVideoTracks().length || !navigator.mediaDevices?.getUserMedia) return
    const next: 'user' | 'environment' = this.facing === 'user' ? 'environment' : 'user'
    const capture = async (facing: 'user' | 'environment') => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } })
        return s.getVideoTracks()[0] ?? null
      } catch {
        return null
      }
    }
    let track = await capture(next)
    let facing = next
    if (!track) {
      facing = this.facing
      track = await capture(facing)
    }
    if (!track) {
      this.notice = 'Could not switch cameras. Check camera permission and try again.'
      this.emit()
      return
    }
    await this.replaceVideoTrack(track, facing)
    this.notice = facing === next ? null : 'This device has no other camera available.'
    this.emit()
  }

  async switchCamera(deviceId: string) {
    if (!deviceId || this.kind !== 'video' || !this.localStream?.getVideoTracks().length || !navigator.mediaDevices?.getUserMedia) return
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } })
      const track = s.getVideoTracks()[0]
      if (track) await this.replaceVideoTrack(track)
    } catch {
      this.notice = 'Could not use that camera.'
      this.emit()
    }
  }

  async switchMicrophone(deviceId: string) {
    if (!deviceId || !this.localStream?.getAudioTracks().length || !navigator.mediaDevices?.getUserMedia) return
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO_CONSTRAINTS, deviceId: { exact: deviceId } } })
      const next = s.getAudioTracks()[0]
      const old = this.localStream.getAudioTracks()[0]
      if (!next || !old) return
      next.enabled = this.micOn
      const sender = this.senders.get(old)
      if (sender) {
        await sender.replaceTrack(next).catch(() => undefined)
        this.senders.delete(old)
        this.senders.set(next, sender)
      }
      old.stop()
      this.localStream.removeTrack(old)
      this.localStream.addTrack(next)
      this.localStream = new MediaStream(this.localStream.getTracks())
      this.emit()
    } catch {
      this.notice = 'Could not use that microphone.'
      this.emit()
    }
  }

  /* ---------- Peer connection ---------- */

  private attachLocal() {
    if (!this.pc || !this.localStream) return
    for (const track of this.localStream.getTracks()) {
      if (this.senders.has(track)) continue
      try {
        this.senders.set(track, this.pc.addTrack(track, this.localStream))
      } catch (error) {
        console.error('[facetime] addTrack failed', error)
      }
    }
  }

  private ensureLink() {
    if (this.pc || this.stopped) return
    if (typeof RTCPeerConnection === 'undefined') {
      this.error = 'This browser does not support video calls.'
      this.emit()
      return
    }
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' })
    this.pc = pc
    pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true
        await pc.setLocalDescription()
        if (pc.localDescription && !this.stopped) void this.sendSignal('offer', pc.localDescription.toJSON())
      } catch (error) {
        console.error('[facetime] negotiation failed', error)
      } finally {
        this.makingOffer = false
      }
    }
    pc.onicecandidate = ({ candidate }) => {
      if (candidate && !this.stopped) void this.sendSignal('ice', candidate.toJSON())
    }
    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track])
      this.remoteStream = stream
      event.track.addEventListener('ended', () => this.emit())
      this.emit()
    }
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState
      if (state === 'connected') {
        this.reconnecting = false
        this.notice = null
        this.emit()
      } else if (state === 'disconnected') {
        this.reconnecting = true
        this.emit()
        if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer)
        this.reconnectTimer = window.setTimeout(() => {
          if (this.stopped || this.pc !== pc || pc.connectionState !== 'disconnected') return
          try {
            pc.restartIce()
          } catch {
            // The peer may already be gone.
          }
        }, 3000)
      } else if (state === 'failed') {
        this.reconnecting = true
        this.emit()
        try {
          pc.restartIce()
        } catch {
          // ignore
        }
      }
    }
    this.attachLocal()
  }

  private async sendSignal(type: 'offer' | 'answer' | 'ice', payload: unknown) {
    await this.post({ action: 'signal', type, payload }).catch(() => null)
  }

  private handleSignal(signal: FriendCallSignal) {
    if (signal.from !== this.peerId || this.stopped) return
    this.queue = this.queue
      .then(async () => {
        this.ensureLink()
        if (!this.pc) return
        await this.processSignal(signal)
      })
      .catch((error) => console.error('[facetime] failed to apply signal', error))
  }

  private async processSignal(signal: FriendCallSignal) {
    const pc = this.pc
    if (!pc || pc.signalingState === 'closed') return
    if (signal.type === 'ice') {
      const candidate = signal.payload as RTCIceCandidateInit
      if (!candidate || typeof candidate.candidate !== 'string') return
      if (!pc.remoteDescription) {
        this.pendingIce.push(candidate)
        return
      }
      try {
        await pc.addIceCandidate(candidate)
      } catch (error) {
        if (!this.ignoreOffer) console.warn('[facetime] addIceCandidate failed', error)
      }
      return
    }
    const description = signal.payload as RTCSessionDescriptionInit
    if (!description || typeof description.sdp !== 'string') return
    const type = description.type === 'answer' ? 'answer' : 'offer'
    if (type === 'answer' && pc.signalingState !== 'have-local-offer') return
    const offerCollision = type === 'offer' && (this.makingOffer || pc.signalingState !== 'stable')
    this.ignoreOffer = !this.polite && offerCollision
    if (this.ignoreOffer) return
    if (offerCollision && this.polite) await pc.setLocalDescription({ type: 'rollback' }).catch(() => undefined)
    await pc.setRemoteDescription({ type, sdp: description.sdp })
    if (type === 'offer') {
      await pc.setLocalDescription()
      if (pc.localDescription) await this.sendSignal('answer', pc.localDescription.toJSON())
    }
    for (const candidate of this.pendingIce.splice(0)) {
      try {
        await pc.addIceCandidate(candidate)
      } catch {
        // The peer may have left while candidates were queued.
      }
    }
  }

  /* ---------- Quality & bandwidth adaptation ---------- */

  private startQualityMonitor() {
    if (this.qualityTimer !== null) return
    this.qualityTimer = window.setInterval(() => void this.measureQuality(), QUALITY_POLL_MS)
  }

  private async measureQuality() {
    const pc = this.pc
    if (!pc || this.stopped || pc.connectionState !== 'connected') return
    try {
      const stats = await pc.getStats()
      let rtt: number | null = null
      let lost = 0
      let received = 0
      stats.forEach((report) => {
        const r = report as unknown as Record<string, unknown>
        if (r.type === 'candidate-pair' && (r.nominated === true || r.state === 'succeeded') && typeof r.currentRoundTripTime === 'number') {
          if (rtt === null || (r.state as string) === 'succeeded') rtt = r.currentRoundTripTime
        }
        if (r.type === 'inbound-rtp' && r.kind === 'video') {
          if (typeof r.packetsLost === 'number') lost = r.packetsLost
          if (typeof r.packetsReceived === 'number') received = r.packetsReceived
        }
      })
      const lossRate = lost + received > 0 ? lost / (lost + received) : 0
      let quality: CallQuality = 'good'
      if (rtt === null) quality = lossRate > 0.08 ? 'poor' : 'unknown'
      else if (rtt <= 0.15 && lossRate <= 0.03) quality = 'good'
      else if (rtt <= 0.4 && lossRate <= 0.1) quality = 'fair'
      else quality = 'poor'
      if (quality !== this.quality) {
        this.quality = quality
        this.emit()
      }
      // Adaptive video bitrate: HD when the link is healthy, a small stream when it is weak.
      const videoSender = [...this.senders.values()].find((s) => s.track?.kind === 'video')
      if (videoSender && typeof videoSender.getParameters === 'function') {
        try {
          const params = videoSender.getParameters()
          if (!params.encodings || params.encodings.length === 0) params.encodings = [{}]
          params.encodings[0].maxBitrate = quality === 'good' ? 1_500_000 : quality === 'fair' ? 500_000 : 150_000
          params.degradationPreference = quality === 'poor' ? 'maintain-framerate' : 'balanced'
          await videoSender.setParameters(params)
        } catch {
          // Some browsers reject sender parameter changes; the call keeps working with browser defaults.
        }
      }
    } catch {
      // Stats are best-effort.
    }
  }

  /* ---------- Ending ---------- */

  /** Local cleanup and ended screen, without telling the server (the other side ended or the call expired). */
  private finish(label: string, call?: FriendCall) {
    if (this.stopped) return
    this.stopLocal()
    const source = call ?? this.call
    const peer = otherPeer(source, this.viewerId)
    const start = source.acceptedAt ? new Date(source.acceptedAt).getTime() : NaN
    const end = source.endedAt ? new Date(source.endedAt).getTime() : Date.now()
    const durationSeconds = Number.isFinite(start) ? Math.max(0, Math.floor((end - start) / 1000)) : 0
    this.onEnded({ peer, kind: this.kind, label, durationSeconds })
  }

  /**
   * User hung up, cancelled or closed the tab. The server `end` action handles both cases: a caller ending
   * a ringing call is recorded as cancelled, and an answered call ends for both sides.
   */
  async hangUp() {
    if (this.stopped) return
    const cancelled = this.call.status === 'ringing' && this.call.callerId === this.viewerId
    this.stopLocal()
    await this.post({ action: 'end' }, true)
    this.onEnded({ peer: otherPeer(this.call, this.viewerId), kind: this.kind, label: cancelled ? 'Call cancelled' : 'Call ended', durationSeconds: 0 })
  }

  /** Stop all local media, timers and the peer connection. Never posts to the server. */
  stopLocal() {
    if (this.stopped) return
    this.stopped = true
    if (this.qualityTimer !== null) window.clearInterval(this.qualityTimer)
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer)
    this.qualityTimer = null
    this.reconnectTimer = null
    this.senders.clear()
    try {
      this.pc?.close()
    } catch {
      // ignore
    }
    this.pc = null
    this.localStream?.getTracks().forEach((track) => {
      try {
        track.stop()
      } catch {
        // ignore
      }
    })
    this.localStream = null
    this.remoteStream?.getTracks().forEach((track) => {
      try {
        track.stop()
      } catch {
        // ignore
      }
    })
    this.remoteStream = null
  }

  dispose() {
    if (this.stopped) return
    this.stopLocal()
    void this.post({ action: 'end' }, true)
  }
}

export class FaceTimeController {
  private state: FaceTimeState = INITIAL
  private listeners = new Set<() => void>()
  private started = false
  private stateTimer: number | null = null
  private toastTimer: number | null = null
  private endedTimer: number | null = null
  private session: FriendCallSession | null = null
  private refreshing = false
  private starting = false
  private answering = false
  private onPageHide = () => {
    const session = this.session
    if (!session) return
    session.stopLocal()
    try {
      // `end` also records a cancelled ring when the caller closes the tab before an answer.
      void fetch(`/api/facetime/calls/${encodeURIComponent(session.call.id)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'end' }),
        keepalive: true,
      }).catch(() => null)
    } catch {
      // Page is unloading.
    }
    this.session = null
    this.set({
      call: null,
      phase: 'idle',
      minimized: false,
      localStream: null,
      remoteStream: null,
      reconnecting: false,
      mediaReady: false,
      notice: null,
    })
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.state
  getServerSnapshot = () => INITIAL

  private set(patch: Partial<FaceTimeState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener())
  }

  start(viewerId: string) {
    if (this.started && this.state.viewerId === viewerId) return
    this.state = { ...INITIAL, viewerId }
    this.started = true
    this.notify()
    window.addEventListener('pagehide', this.onPageHide)
    void this.refresh()
    this.stateTimer = window.setInterval(() => void this.refresh(), STATE_POLL_MS)
  }

  stop() {
    this.started = false
    if (this.stateTimer !== null) window.clearInterval(this.stateTimer)
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer)
    if (this.endedTimer !== null) window.clearTimeout(this.endedTimer)
    this.stateTimer = null
    this.toastTimer = null
    this.endedTimer = null
    window.removeEventListener('pagehide', this.onPageHide)
    this.session?.dispose()
    this.session = null
    this.state = INITIAL
    this.notify()
  }

  private notify() {
    this.listeners.forEach((listener) => listener())
  }

  private toast(message: string) {
    this.set({ toast: message })
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.set({ toast: null }), 4500)
  }

  clearToast() {
    this.set({ toast: null })
  }

  /** Background poll while idle: finds incoming rings and resumes a call after a page reload. */
  async refresh() {
    if (!this.started || this.session || this.refreshing) return
    if (this.state.phase === 'ringing' || this.state.phase === 'active') return
    this.refreshing = true
    try {
      const res = await fetch('/api/facetime/state', { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as { incoming?: FriendCall | null; active?: FriendCall | null; settings?: FriendCallSettings }
      if (this.session || !this.started) return
      const patch: Partial<FaceTimeState> = {}
      if (data.settings) patch.settings = data.settings
      if (data.active && !this.state.incoming && this.state.phase !== 'ended') {
        this.set(patch)
        if (data.active.status === 'ringing' && data.active.callerId !== this.state.viewerId) {
          this.set({ incoming: data.active })
        } else {
          this.beginSession(data.active)
          return
        }
        return
      }
      if (data.incoming) {
        if (this.state.phase === 'ended') {
          this.set(patch)
          return
        }
        if (!this.state.incoming || this.state.incoming.id !== data.incoming.id) patch.incoming = data.incoming
        this.set(patch)
      } else {
        if (this.state.incoming) patch.incoming = null
        this.set(patch)
      }
    } catch {
      // Offline for now; try again on the next tick.
    } finally {
      this.refreshing = false
    }
  }

  async startCall(peer: { userId: string; tag: string; avatar: string }, kind: CallKind = 'video') {
    if (this.session || this.state.incoming || this.starting) {
      this.toast('You are already in a call.')
      return
    }
    this.starting = true
    try {
      const res = await fetch('/api/facetime/calls', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'start', calleeId: peer.userId, kind }),
      })
      const json = (await res.json().catch(() => ({}))) as { call?: FriendCall; error?: string }
      if (!res.ok || !json.call) {
        this.toast(json.error || 'Could not start the call.')
        return
      }
      this.set({ incoming: null, ended: null, error: null, notice: null, minimized: false, speakerMuted: false, quality: 'unknown' })
      this.beginSession(json.call)
    } catch {
      this.toast('Could not reach the server. Check your connection.')
    } finally {
      this.starting = false
    }
  }

  async acceptIncoming() {
    const incoming = this.state.incoming
    if (!incoming || this.session || this.answering) return
    this.answering = true
    try {
      const res = await fetch(`/api/facetime/calls/${encodeURIComponent(incoming.id)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'accept' }),
      })
      const json = (await res.json().catch(() => ({}))) as { call?: FriendCall; error?: string }
      if (!res.ok || !json.call) {
        this.toast(json.error || 'This call is no longer available.')
        this.set({ incoming: null })
        return
      }
      this.set({ incoming: null, ended: null, error: null, notice: null, minimized: false, speakerMuted: false, quality: 'unknown' })
      this.beginSession(json.call)
    } catch {
      this.toast('Could not answer the call. Check your connection.')
    } finally {
      this.answering = false
    }
  }

  async declineIncoming() {
    const incoming = this.state.incoming
    if (!incoming) return
    this.set({ incoming: null })
    await fetch(`/api/facetime/calls/${encodeURIComponent(incoming.id)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'decline' }),
    }).catch(() => null)
  }

  private beginSession(call: FriendCall) {
    if (!this.state.viewerId) return
    if (this.session) return
    const session = new FriendCallSession(
      this.state.viewerId,
      call,
      (patch) => {
        if (this.session !== session) return
        this.set(patch)
      },
      (ended) => this.handleEnded(session, ended),
    )
    this.session = session
    this.set({
      call,
      phase: call.status === 'ringing' && call.callerId === this.state.viewerId ? 'ringing' : 'active',
      localStream: null,
      remoteStream: null,
      micOn: true,
      cameraOn: call.kind === 'video',
      facing: 'user',
      quality: 'unknown',
      reconnecting: false,
      mediaReady: false,
      notice: null,
      error: null,
      minimized: false,
    })
    void session.start()
  }

  private handleEnded(session: FriendCallSession, ended: FaceTimeEnded) {
    if (this.session !== session) return
    this.session = null
    this.set({
      call: null,
      phase: 'ended',
      ended,
      incoming: null,
      localStream: null,
      remoteStream: null,
      minimized: false,
      reconnecting: false,
      mediaReady: false,
      notice: null,
      error: null,
      quality: 'unknown',
    })
    if (this.endedTimer !== null) window.clearTimeout(this.endedTimer)
    this.endedTimer = window.setTimeout(() => {
      this.endedTimer = null
      if (this.state.phase !== 'ended') return
      this.set({ phase: 'idle', ended: null })
      void this.refresh()
    }, ENDED_SCREEN_MS)
  }

  hangUp() {
    void this.session?.hangUp()
  }

  minimize() {
    if (this.session) this.set({ minimized: true })
  }

  restore() {
    this.set({ minimized: false })
  }

  toggleMic() {
    this.session?.toggleMic()
  }

  toggleCamera() {
    this.session?.toggleCamera()
  }

  flipCamera() {
    void this.session?.flipCamera()
  }

  switchCamera(deviceId: string) {
    void this.session?.switchCamera(deviceId)
  }

  switchMicrophone(deviceId: string) {
    void this.session?.switchMicrophone(deviceId)
  }

  toggleSpeakerMuted() {
    this.set({ speakerMuted: !this.state.speakerMuted })
  }

  setSpeaker(deviceId: string | null) {
    this.set({ speakerId: deviceId })
  }
}

/** One controller per browser tab, so the call survives page navigation inside DGE. */
const globalForCalls = globalThis as unknown as { __dgeFaceTime?: FaceTimeController }
export const faceTimeController: FaceTimeController = globalForCalls.__dgeFaceTime ?? new FaceTimeController()
if (!globalForCalls.__dgeFaceTime) globalForCalls.__dgeFaceTime = faceTimeController
