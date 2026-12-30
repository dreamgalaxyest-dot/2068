'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { OrbitCall } from '@/lib/social/orbit'
import { captureScreenShare, stopMediaStream } from '@/lib/webrtc/screen-share'

type OrbitCallSignal = { id: number; from: string; type: 'offer' | 'answer' | 'ice'; payload: unknown }

/** The video track on a peer connection is camera unless its stream id is labelled 'screen' in the signal. */
export type OrbitRemoteFeed = { camera?: MediaStream; screen?: MediaStream }

export type OrbitCallState = {
  phase: 'starting' | 'live' | 'ended'
  callStatus: OrbitCall['status'] | null
  localStream: MediaStream | null
  /** The captured screen while this device is sharing. */
  localScreen: MediaStream | null
  sharingScreen: boolean
  remotes: Record<string, OrbitRemoteFeed>
  connected: string[]
  micOn: boolean
  cameraOn: boolean
  facing: 'user' | 'environment'
  error: string | null
  notice: string | null
}

const INITIAL: OrbitCallState = {
  phase: 'starting',
  callStatus: null,
  localStream: null,
  localScreen: null,
  sharingScreen: false,
  remotes: {},
  connected: [],
  micOn: true,
  cameraOn: true,
  facing: 'user',
  error: null,
  notice: null,
}

type StreamKind = 'camera' | 'screen'

type PeerLink = {
  peerId: string
  pc: RTCPeerConnection
  polite: boolean
  makingOffer: boolean
  ignoreOffer: boolean
  queue: Promise<void>
  senders: Map<MediaStreamTrack, RTCRtpSender>
  remoteStreams: Map<string, MediaStream>
  remoteKinds: Record<string, StreamKind>
  pendingIce: RTCIceCandidateInit[]
}

const FALLBACK_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]
const POLL_MS = 650
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Mesh WebRTC engine for Orbit video calls (1-on-1 and group). Every joined participant holds one
 * RTCPeerConnection to every other joined participant. Offers/answers/candidates travel through the
 * thread's call API using short polling. Uses the "perfect negotiation" pattern so either side can offer
 * without glare. Audio + video only; hang-up sends leave/end so the server ends the call for everyone.
 */
export class OrbitCallEngine {
  private state: OrbitCallState = INITIAL
  private listeners = new Set<() => void>()
  private links = new Map<string, PeerLink>()
  private iceServers: RTCIceServer[] = FALLBACK_ICE
  private localStream: MediaStream | null = null
  private stopped = false
  private started = false
  private cursor = 0
  private failures = 0
  private onEnded?: () => void

  constructor(
    readonly threadId: string,
    readonly callId: string,
    readonly viewerId: string,
    readonly isHost: boolean,
    onEnded?: () => void,
  ) {
    this.onEnded = onEnded
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.state
  getServerSnapshot = () => INITIAL

  private set(patch: Partial<OrbitCallState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((l) => l())
  }

  private post(body: Record<string, unknown>, keepalive = false) {
    return fetch(`/api/orbit/${encodeURIComponent(this.threadId)}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ callId: this.callId, ...body }),
      keepalive,
    }).catch(() => null)
  }

  async start() {
    if (this.started || this.stopped) return
    this.started = true
    this.set({ phase: 'starting', error: null, notice: null })
    try {
      const res = await fetch('/api/live/ice', { cache: 'no-store' })
      if (res.ok) {
        const data = (await res.json()) as { iceServers?: RTCIceServer[] }
        if (Array.isArray(data.iceServers) && data.iceServers.length) this.iceServers = data.iceServers
      }
    } catch {
      // Keep the public STUN fallback.
    }
    await this.openMedia()
    if (this.stopped) return
    this.set({ phase: 'live' })
    void this.loop()
  }

  /** Stops everything and tells the server the caller left (host ends the call for the whole room). */
  async hangUp() {
    if (this.stopped) return
    const wasStopped = this.stopped
    this.cleanup()
    if (!wasStopped) {
      await this.post({ action: this.isHost ? 'end' : 'leave' }, true)
      this.set({ phase: 'ended', callStatus: 'ended', localScreen: null, sharingScreen: false })
      this.onEnded?.()
    }
  }

  /** Component unmount: leave the call without re-entering React state. */
  dispose() {
    if (this.stopped) return
    this.cleanup()
    void this.post({ action: this.isHost ? 'end' : 'leave' }, true)
  }

  private cleanup() {
    this.stopped = true
    this.links.forEach((link) => {
      try {
        link.pc.close()
      } catch {
        // ignore
      }
    })
    this.links.clear()
    stopMediaStream(this.state.localScreen)
    this.localStream?.getTracks().forEach((track) => track.stop())
    this.localStream = null
    this.state = { ...this.state, localScreen: null }
  }

  private remoteEnded() {
    if (this.stopped) return
    this.cleanup()
    this.set({ phase: 'ended', callStatus: 'ended', remotes: {}, connected: [], localStream: null, localScreen: null, sharingScreen: false })
    this.onEnded?.()
  }

  private async loop() {
    while (!this.stopped) {
      try {
        const alive = await this.tick()
        if (!alive) {
          this.remoteEnded()
          return
        }
        this.failures = 0
      } catch {
        this.failures += 1
        if (this.failures === 4) this.set({ error: 'Call connection is unstable. Retrying…' })
        if (this.failures >= 12) {
          this.set({ error: 'Lost connection to the call. Hang up and call again.' })
          this.remoteEnded()
          return
        }
      }
      if (this.stopped) return
      await sleep(POLL_MS)
    }
  }

  private async tick(): Promise<boolean> {
    const res = await fetch(
      `/api/orbit/${encodeURIComponent(this.threadId)}/call?callId=${encodeURIComponent(this.callId)}&after=${this.cursor}`,
      { cache: 'no-store' },
    )
    if (res.status === 403 || res.status === 404) return false
    if (!res.ok) throw new Error('poll failed')
    const data = (await res.json()) as { call: OrbitCall | null; signals?: OrbitCallSignal[] }
    const call = data.call
    const alive = Boolean(call && call.id === this.callId && call.status !== 'ended')
    for (const signal of data.signals ?? []) {
      if (signal.id > this.cursor) this.cursor = signal.id
      if (alive) this.handleSignal(signal)
    }
    if (!alive || !call) return false
    if (this.state.callStatus !== call.status) this.set({ callStatus: call.status })
    const joined = call.participants.filter((p) => p.state === 'joined').map((p) => p.userId)
    this.syncPeers(joined)
    if (this.failures > 0) this.set({ error: null })
    return true
  }

  /* ---------- Media ---------- */

  private async openMedia() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.set({ notice: 'Camera and microphone are not available in this browser. You can still see and hear the call.' })
      return
    }
    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      } catch {
        stream = null
      }
    }
    if (!stream) {
      this.set({ notice: 'Camera and microphone access was blocked. You can still see and hear the call.' })
      return
    }
    stream.getAudioTracks().forEach((t) => (t.enabled = this.state.micOn))
    stream.getVideoTracks().forEach((t) => (t.enabled = this.state.cameraOn))
    this.localStream = stream
    if (this.stopped) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    this.set({ localStream: stream })
    this.links.forEach((link) => this.attachLocal(link))
  }

  toggleMic() {
    const micOn = !this.state.micOn
    this.localStream?.getAudioTracks().forEach((t) => (t.enabled = micOn))
    this.set({ micOn })
    void this.post({ action: 'media', micOn })
  }

  toggleCamera() {
    const cameraOn = !this.state.cameraOn
    this.localStream?.getVideoTracks().forEach((t) => (t.enabled = cameraOn))
    this.set({ cameraOn })
    void this.post({ action: 'media', cameraOn })
  }

  async flipCamera() {
    const stream = this.localStream
    const oldTrack = stream?.getVideoTracks()[0]
    if (!stream || !oldTrack || !navigator.mediaDevices?.getUserMedia) return
    const next: 'user' | 'environment' = this.state.facing === 'user' ? 'environment' : 'user'
    const capture = (facing: 'user' | 'environment') =>
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } })
        .then((s) => s.getVideoTracks()[0] ?? null)
        .catch(() => null)
    const senders = [...this.links.values()].flatMap((link) => {
      const sender = link.senders.get(oldTrack)
      return sender ? [{ link, sender }] : []
    })
    oldTrack.stop()
    let facing = next
    let newTrack = await capture(next)
    if (!newTrack) {
      facing = this.state.facing
      newTrack = await capture(facing)
    }
    if (!newTrack) {
      this.set({ notice: 'Could not switch cameras. Check camera permission and try again.' })
      return
    }
    newTrack.enabled = this.state.cameraOn
    stream.removeTrack(oldTrack)
    stream.addTrack(newTrack)
    await Promise.all(
      senders.map(async ({ link, sender }) => {
        await sender.replaceTrack(newTrack).catch(() => undefined)
        link.senders.delete(oldTrack)
        link.senders.set(newTrack, sender)
      }),
    )
    this.set({ facing, localStream: stream, notice: facing === next ? null : 'This device has no other camera available.' })
  }

  /* ---------- Screen sharing ---------- */

  /**
   * Captures this device's screen and sends it as a second video track on every peer link. Voice keeps
   * running on the camera stream. Stops by itself if the browser's own "Stop sharing" button is pressed.
   */
  async startScreenShare() {
    if (this.stopped || this.state.sharingScreen) return
    const result = await captureScreenShare()
    if (this.stopped) {
      stopMediaStream(result.stream)
      return
    }
    if (!result.stream) {
      if (result.cancelled) {
        this.set({ notice: 'Screen share was cancelled.' })
        return
      }
      this.set({ error: result.error, notice: null })
      return
    }
    const screen = result.stream
    screen.getVideoTracks()[0]?.addEventListener('ended', () => this.stopScreenShare(), { once: true })
    this.set({ localScreen: screen, sharingScreen: true, error: null, notice: null })
    this.links.forEach((link) => this.attachLocal(link))
  }

  /** Stops only the screen share. The call, camera, microphone and avatar keep running. */
  stopScreenShare() {
    const screen = this.state.localScreen
    if (!screen && !this.state.sharingScreen) return
    screen?.getTracks().forEach((track) => {
      track.stop()
      this.links.forEach((link) => {
        const sender = link.senders.get(track)
        if (!sender) return
        try {
          if (link.pc.signalingState !== 'closed') link.pc.removeTrack(sender)
        } catch {
          // The peer connection may already be closing.
        }
        link.senders.delete(track)
      })
    })
    this.set({ localScreen: null, sharingScreen: false })
  }

  /* ---------- Peer mesh ---------- */

  private syncPeers(joined: string[]) {
    const wanted = new Set(joined.filter((id) => id !== this.viewerId))
    for (const id of wanted) {
      if (!this.links.has(id)) this.ensureLink(id)
    }
    for (const id of [...this.links.keys()]) {
      if (!wanted.has(id)) this.closeLink(id)
    }
    const connected = [...wanted].sort()
    const current = this.state.connected
    if (connected.length !== current.length || connected.some((id, i) => id !== current[i])) this.set({ connected })
  }

  private ensureLink(peerId: string): PeerLink {
    const existing = this.links.get(peerId)
    if (existing) return existing
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' })
    const link: PeerLink = {
      peerId,
      pc,
      polite: this.viewerId < peerId,
      makingOffer: false,
      ignoreOffer: false,
      queue: Promise.resolve(),
      senders: new Map(),
      remoteStreams: new Map(),
      remoteKinds: {},
      pendingIce: [],
    }
    this.links.set(peerId, link)

    pc.onnegotiationneeded = async () => {
      try {
        link.makingOffer = true
        await pc.setLocalDescription()
        if (pc.localDescription && !this.stopped) {
          void this.sendSignal(peerId, 'offer', { ...pc.localDescription.toJSON(), streams: this.localStreamKinds() })
        }
      } catch (error) {
        console.error('[orbit-call] negotiation failed', error)
      } finally {
        link.makingOffer = false
      }
    }
    pc.onicecandidate = ({ candidate }) => {
      if (candidate && !this.stopped) void this.sendSignal(peerId, 'ice', candidate.toJSON())
    }
    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track])
      link.remoteStreams.set(stream.id, stream)
      if (!stream.getTracks().includes(event.track)) stream.addTrack(event.track)
      event.track.addEventListener('ended', () => this.updateRemote(link))
      stream.onremovetrack = () => this.updateRemote(link)
      this.updateRemote(link)
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        try {
          pc.restartIce()
        } catch {
          // ignore
        }
      }
    }
    this.attachLocal(link)
    return link
  }

  /** Stream id -> kind map sent with every offer and answer so the far side can split camera and screen. */
  private localStreamKinds(): Record<string, StreamKind> {
    const kinds: Record<string, StreamKind> = {}
    if (this.localStream) kinds[this.localStream.id] = 'camera'
    if (this.state.localScreen) kinds[this.state.localScreen.id] = 'screen'
    return kinds
  }

  private updateRemote(link: PeerLink) {
    const feed: OrbitRemoteFeed = {}
    for (const [id, stream] of [...link.remoteStreams]) {
      const tracks = stream.getTracks()
      if (!tracks.length || !tracks.some((t) => t.readyState === 'live')) {
        link.remoteStreams.delete(id)
        continue
      }
      const kind = link.remoteKinds[id] ?? 'camera'
      if (kind === 'screen') {
        if (stream.getVideoTracks().length) feed.screen = stream
      } else {
        feed.camera = stream
      }
    }
    this.set({ remotes: { ...this.state.remotes, [link.peerId]: feed } })
  }

  private attachLocal(link: PeerLink) {
    for (const stream of [this.localStream, this.state.localScreen]) {
      if (!stream) continue
      for (const track of stream.getTracks()) {
        if (!link.senders.has(track)) {
          try {
            link.senders.set(track, link.pc.addTrack(track, stream))
          } catch (error) {
            console.error('[orbit-call] addTrack failed', error)
          }
        }
      }
    }
  }

  private closeLink(peerId: string) {
    const link = this.links.get(peerId)
    if (!link) return
    try {
      link.pc.close()
    } catch {
      // ignore
    }
    this.links.delete(peerId)
    const remotes = { ...this.state.remotes }
    delete remotes[peerId]
    this.set({ remotes })
  }

  private sendSignal(to: string, type: OrbitCallSignal['type'], payload: unknown) {
    return this.post({ action: 'signal', to, type, payload }).catch(() => null)
  }

  private handleSignal(signal: OrbitCallSignal) {
    if (signal.from === this.viewerId) return
    const link = this.links.get(signal.from) ?? this.ensureLink(signal.from)
    link.queue = link.queue.then(() => this.processSignal(link, signal)).catch((error) => {
      console.error('[orbit-call] failed to apply signal', error)
    })
  }

  private async processSignal(link: PeerLink, signal: OrbitCallSignal) {
    const { pc } = link
    if (pc.signalingState === 'closed') return
    if (signal.type === 'ice') {
      const candidate = signal.payload as RTCIceCandidateInit
      if (!candidate || typeof candidate.candidate !== 'string') return
      if (!pc.remoteDescription) {
        link.pendingIce.push(candidate)
        return
      }
      try {
        await pc.addIceCandidate(candidate)
      } catch (error) {
        if (!link.ignoreOffer) console.warn('[orbit-call] addIceCandidate failed', error)
      }
      return
    }

    const description = signal.payload as RTCSessionDescriptionInit & { streams?: Record<string, unknown> }
    if (!description || typeof description.sdp !== 'string') return
    // A duplicate or late answer has no pending offer to attach to.
    if (signal.type === 'answer' && pc.signalingState !== 'have-local-offer') return
    const offerCollision = signal.type === 'offer' && (link.makingOffer || pc.signalingState !== 'stable')
    link.ignoreOffer = !link.polite && offerCollision
    if (link.ignoreOffer) return
    if (offerCollision && link.polite) await pc.setLocalDescription({ type: 'rollback' })
    if (description.streams && typeof description.streams === 'object') {
      // The sender lists every stream it still has; anything missing (a stopped screen share) is gone.
      const kinds: Record<string, StreamKind> = {}
      for (const [id, kind] of Object.entries(description.streams)) {
        if (kind === 'camera' || kind === 'screen') kinds[id] = kind
      }
      link.remoteKinds = kinds
      for (const id of [...link.remoteStreams.keys()]) {
        if (!(id in kinds)) link.remoteStreams.delete(id)
      }
    }
    await pc.setRemoteDescription({ type: description.type, sdp: description.sdp })
    this.updateRemote(link)
    if (description.type === 'offer') {
      await pc.setLocalDescription()
      if (pc.localDescription) {
        await this.sendSignal(link.peerId, 'answer', { ...pc.localDescription.toJSON(), streams: this.localStreamKinds() })
      }
    }
    for (const candidate of link.pendingIce.splice(0)) {
      try {
        await pc.addIceCandidate(candidate)
      } catch {
        // The peer may have left while candidates were queued.
      }
    }
  }
}

/** Creates one engine per call panel mount and disposes it (leaving the call) on unmount. */
export function useOrbitCall(threadId: string, callId: string, viewerId: string, isHost: boolean, onEnded?: () => void) {
  const [engine] = useState(() => new OrbitCallEngine(threadId, callId, viewerId, isHost, onEnded))
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getServerSnapshot)

  // React Strict Mode runs mount → cleanup → mount in dev. Defer the hang-up on unmount by a moment so a
  // same-commit remount cancels it instead of ending the call that just started.
  const disposeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (disposeTimer.current) {
      clearTimeout(disposeTimer.current)
      disposeTimer.current = null
    }
    void engine.start()
    return () => {
      disposeTimer.current = setTimeout(() => {
        disposeTimer.current = null
        engine.dispose()
      }, 250)
    }
    // The engine lifetime is tied to the call id; a new call gets a new panel key.
  }, [engine])

  return { engine, state }
}
