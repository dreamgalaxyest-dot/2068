import {
  fetchIceServers,
  joinMatch,
  leaveMatch,
  sendSignal,
  SignalingError,
  subscribeToEvents,
  updatePeer,
  type SignalingStatus,
} from './signaling-client'
import { captureScreenShare, screenShareSupport } from '@/lib/webrtc/screen-share'
import {
  QUALITY_PRESETS,
  type PeerRole,
  type PeersSnapshot,
  type PublicPeer,
  type QualityPreset,
  type SignalEnvelope,
  type SignalType,
  type StreamKind,
  type StreamMeta,
} from './types'

export type HealthLevel = 'good' | 'fair' | 'poor' | 'connecting' | 'down'

export type LinkHealth = {
  connection: RTCPeerConnectionState
  level: HealthLevel
  rttMs?: number
  lossPct?: number
  kbpsOut?: number
  kbpsIn?: number
  resolution?: string
}

export type CameraFacing = 'user' | 'environment'

export type GoLiveOptions = {
  facing?: CameraFacing
  /** 'camera' broadcasts the camera (Go Live); 'screen' captures this device's screen natively (Go Live Game Share). */
  source?: 'camera' | 'screen'
  /** With a screen source, also open the camera as a movable FaceCam. Without it only the microphone is added. */
  facecam?: boolean
}

/** True where the browser can capture its own screen (desktop browsers, newer Android Chrome). iPhone cannot. */
export function supportsScreenShare() {
  return screenShareSupport().supported
}

export type RemoteFeed = { screen?: MediaStream; camera?: MediaStream }

export type LiveState = {
  phase: 'idle' | 'joining' | 'joined' | 'error'
  error?: string
  notice?: string
  self?: PublicPeer
  peers: PublicPeer[]
  viewerCount: number
  signaling: SignalingStatus | 'idle'
  turnConfigured: boolean
  live: boolean
  goingLive: boolean
  micOn: boolean
  cameraOn: boolean
  quality: QualityPreset['id']
  /** Which physical camera is capturing: the selfie camera ('user') or the outward one ('environment'). */
  facing: CameraFacing
  localCamera?: MediaStream
  /** The captured screen while broadcasting Game Share natively. */
  localScreen?: MediaStream
  remotes: Record<string, RemoteFeed>
  links: Record<string, LinkHealth>
}

type PeerLink = {
  peerId: string
  pc: RTCPeerConnection
  polite: boolean
  makingOffer: boolean
  ignoreOffer: boolean
  queue: Promise<void>
  senders: Map<MediaStreamTrack, RTCRtpSender>
  remoteStreams: Map<string, MediaStream>
  remoteKinds: StreamMeta['streams']
  pendingIce: RTCIceCandidateInit[]
  prev?: { at: number; bytesOut: number; bytesIn: number; lost: number; received: number }
}

const INITIAL_STATE: LiveState = {
  phase: 'idle',
  peers: [],
  viewerCount: 0,
  signaling: 'idle',
  turnConfigured: false,
  live: false,
  goingLive: false,
  micOn: true,
  cameraOn: true,
  quality: 'high',
  facing: 'user',
  remotes: {},
  links: {},
}

const FALLBACK_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]
const STATS_INTERVAL_MS = 2_000

function preset(id: QualityPreset['id']) {
  return QUALITY_PRESETS.find((p) => p.id === id) ?? QUALITY_PRESETS[1]
}

function healthFrom(connection: RTCPeerConnectionState, rttMs?: number, lossPct?: number): HealthLevel {
  if (connection === 'new' || connection === 'connecting') return 'connecting'
  if (connection !== 'connected') return 'down'
  const rtt = rttMs ?? 0
  const loss = lossPct ?? 0
  if (rtt < 150 && loss < 2) return 'good'
  if (rtt < 300 && loss < 6) return 'fair'
  return 'poor'
}

/**
 * Owns the signaling subscription, local capture, and one RTCPeerConnection per remote peer.
 * Uses the "perfect negotiation" pattern so either side can (re)negotiate without glare.
 * Competitors connect to everyone; spectators connect only to competitors (receive-only mesh).
 */
export class LiveSession {
  private state: LiveState = INITIAL_STATE
  private listeners = new Set<() => void>()
  private links = new Map<string, PeerLink>()
  private iceServers: RTCIceServer[] = FALLBACK_ICE
  private secret?: string
  private unsubscribe?: () => void
  private statsTimer?: ReturnType<typeof setInterval>
  private onPageHide = () => this.leave()

  constructor(readonly matchId: string) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.state

  getServerSnapshot = () => INITIAL_STATE

  private set(patch: Partial<LiveState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((l) => l())
  }

  private get isCompetitor() {
    return this.state.self?.role === 'competitor'
  }

  async join(role: PeerRole, displayName: string) {
    if (this.state.phase === 'joining' || this.state.phase === 'joined') return
    this.set({ phase: 'joining', error: undefined, notice: undefined })
    try {
      const [ice, joined] = await Promise.all([
        fetchIceServers().catch(() => ({ iceServers: FALLBACK_ICE, turn: false })),
        joinMatch(this.matchId, role, displayName),
      ])
      this.iceServers = ice.iceServers
      this.secret = joined.secret
      this.set({
        phase: 'joined',
        self: joined.self,
        turnConfigured: ice.turn,
        peers: joined.peers,
        viewerCount: joined.peers.filter((p) => p.role === 'spectator').length + (role === 'spectator' ? 1 : 0),
      })
      this.syncLinks(joined.peers)
      this.unsubscribe = subscribeToEvents(this.matchId, joined.secret, {
        onPeers: (s) => this.handlePeers(s),
        onSignal: (s) => this.handleSignal(s),
        onStatus: (signaling) => this.set({ signaling }),
        onEvicted: () => {
          this.teardown()
          this.set({ ...INITIAL_STATE, phase: 'error', error: 'You were disconnected from this match. Join again to continue.' })
        },
      })
      this.statsTimer = setInterval(() => void this.collectStats(), STATS_INTERVAL_MS)
      window.addEventListener('pagehide', this.onPageHide)
    } catch (error) {
      const message =
        error instanceof SignalingError && error.status === 503
          ? 'Live signaling is offline right now. Try again shortly.'
          : error instanceof Error
            ? error.message
            : 'Could not join this match.'
      this.set({ phase: 'error', error: message })
    }
  }

  leave() {
    if (this.state.phase === 'idle') return
    const secret = this.secret
    this.teardown()
    if (secret) void leaveMatch(this.matchId, secret)
    this.set(INITIAL_STATE)
  }

  private teardown() {
    this.unsubscribe?.()
    this.unsubscribe = undefined
    if (this.statsTimer) clearInterval(this.statsTimer)
    window.removeEventListener('pagehide', this.onPageHide)
    this.stopLocalTracks()
    this.links.forEach((link) => link.pc.close())
    this.links.clear()
    this.secret = undefined
  }

  /* ---------- Broadcasting (competitors) ---------- */

  async goLive(options: GoLiveOptions = {}) {
    if (!this.isCompetitor || this.state.live || this.state.goingLive) return
    const facing = options.facing ?? 'user'
    this.set({ goingLive: true, error: undefined, notice: undefined, facing })
    const q = preset(this.state.quality)

    try {
      const sharing = options.source === 'screen'
      let screen: MediaStream | null = null
      if (sharing) {
        screen = await this.openScreen(q)
        if (!screen) {
          this.set({ goingLive: false })
          return
        }
      }

      const camera = sharing && !options.facecam ? await this.openMicrophone() : await this.openCamera(facing, q)

      if (!camera && !screen) {
        this.set({
          goingLive: false,
          notice: 'Allow camera and microphone access to go live, or link Twitch, YouTube or Kick instead.',
        })
        return
      }

      camera?.getVideoTracks().forEach((t) => (t.contentHint = 'motion'))
      camera?.getAudioTracks().forEach((t) => (t.enabled = this.state.micOn))
      camera?.getVideoTracks().forEach((t) => (t.enabled = this.state.cameraOn))
      screen?.getVideoTracks().forEach((t) => {
        t.contentHint = 'motion'
        // The browser's own "Stop sharing" button ends the broadcast instead of leaving viewers on a frozen frame.
        t.addEventListener('ended', () => this.endLive(), { once: true })
      })

      this.set({ localCamera: camera ?? undefined, localScreen: screen ?? undefined, live: true, goingLive: false })
      this.links.forEach((link) => this.attachLocal(link))
      await this.publishStreamKind()
      void this.patchSelf({ muted: !this.state.micOn || !camera?.getAudioTracks().length })
      if (sharing && !camera?.getAudioTracks().length) {
        this.set({ notice: 'Your microphone is unavailable, so viewers only hear shared audio.' })
      }
    } catch (error) {
      console.error('[live] go live failed', error)
      this.set({
        goingLive: false,
        notice: 'Could not start your broadcast. Allow camera or screen access and try again, or link Twitch, YouTube or Kick.',
      })
    }
  }

  endLive() {
    if (!this.state.live) return
    this.stopLocalTracks()
    this.set({ live: false, localCamera: undefined, localScreen: undefined })
    void this.publishStreamKind()
  }

  /**
   * Adds a screen share to the running broadcast while camera and microphone keep streaming. When the
   * broadcaster is not live yet, this starts a screen broadcast (with the camera as a FaceCam if asked).
   */
  async startScreenShare(facecam = true) {
    if (!this.isCompetitor || this.state.goingLive || this.state.localScreen) return
    if (!this.state.live) {
      await this.goLive({ source: 'screen', facecam })
      return
    }
    const q = preset(this.state.quality)
    const stream = await this.openScreen(q)
    if (!stream) return
    stream.getVideoTracks().forEach((t) => {
      t.contentHint = 'motion'
      // The browser's own "Stop sharing" button stops only the screen share, never the whole broadcast.
      t.addEventListener('ended', () => this.stopScreenShare(), { once: true })
    })
    this.set({ localScreen: stream, notice: undefined })
    this.links.forEach((link) => this.attachLocal(link))
    await this.publishStreamKind()
  }

  /** Stops only the screen share. The camera, microphone and the live stream to viewers continue. */
  stopScreenShare() {
    const screen = this.state.localScreen
    if (!screen) return
    screen.getTracks().forEach((track) => {
      track.stop()
      this.detachTrack(track)
    })
    this.set({ localScreen: undefined })
    this.links.forEach((link) => this.attachLocal(link))
    const stillHasMedia = Boolean(this.state.localCamera?.getTracks().some((t) => t.readyState === 'live'))
    if (stillHasMedia) void this.publishStreamKind()
    else this.endLive()
  }

  private async openScreen(q: QualityPreset) {
    const result = await captureScreenShare({ width: q.width, height: q.height, frameRate: q.frameRate })
    if (!result.stream) {
      this.set({
        notice: result.cancelled
          ? 'Screen share was cancelled. Pick a screen, window or tab to share and try again.'
          : (result.error ?? 'Screen capture is not available on this device. Broadcast your camera instead.'),
      })
    }
    return result.stream
  }

  private openMicrophone() {
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    if (!media?.getUserMedia) return Promise.resolve(null)
    return media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null)
  }

  private openCamera(facing: CameraFacing, q: QualityPreset) {
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    if (!media?.getUserMedia) return Promise.resolve(null)
    const video: MediaTrackConstraints = {
      facingMode: { ideal: facing },
      width: { ideal: Math.min(q.width, 1280) },
      height: { ideal: Math.min(q.height, 720) },
      frameRate: { ideal: 30 },
    }
    return media
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video })
      .catch(() => media.getUserMedia({ audio: true }).catch(() => null))
  }

  /**
   * Switches between the selfie and outward camera. The old video track is stopped before the new one is
   * requested because most phones cannot open two cameras at once; the new track then replaces the old one
   * on every peer connection without renegotiating, so viewers see a brief freeze instead of a reconnect.
   */
  async flipCamera() {
    const stream = this.state.localCamera
    const oldTrack = stream?.getVideoTracks()[0]
    if (!stream || !oldTrack) return
    const next: CameraFacing = this.state.facing === 'user' ? 'environment' : 'user'
    const q = preset(this.state.quality)

    const senders = [...this.links.values()].flatMap((link) => {
      const sender = link.senders.get(oldTrack)
      return sender ? [{ link, sender }] : []
    })

    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    if (!media?.getUserMedia) return
    const capture = async (facing: CameraFacing) =>
      media
        .getUserMedia({
          video: { facingMode: { exact: facing }, width: { ideal: Math.min(q.width, 1280) }, height: { ideal: Math.min(q.height, 720) }, frameRate: { ideal: 30 } },
        })
        .then((s) => s.getVideoTracks()[0] ?? null)
        .catch(() => null)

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
    newTrack.contentHint = 'motion'
    newTrack.enabled = this.state.cameraOn

    stream.removeTrack(oldTrack)
    stream.addTrack(newTrack)
    await Promise.all(
      senders.map(async ({ link, sender }) => {
        await sender.replaceTrack(newTrack).catch(() => {})
        link.senders.delete(oldTrack)
        link.senders.set(newTrack, sender)
      }),
    )
    this.set({
      facing,
      notice: facing === next ? undefined : 'This device has no other camera available.',
    })
  }

  toggleMic() {
    const micOn = !this.state.micOn
    this.state.localCamera?.getAudioTracks().forEach((t) => (t.enabled = micOn))
    this.set({ micOn })
    if (this.state.live) void this.patchSelf({ muted: !micOn })
  }

  toggleCamera() {
    const cameraOn = !this.state.cameraOn
    this.state.localCamera?.getVideoTracks().forEach((t) => (t.enabled = cameraOn))
    this.set({ cameraOn })
    void this.publishStreamKind()
  }

  setQuality(id: QualityPreset['id']) {
    this.set({ quality: id })
    const q = preset(id)
    this.state.localCamera
      ?.getVideoTracks()
      .forEach((t) => void t.applyConstraints({ width: { ideal: Math.min(q.width, 1280) }, height: { ideal: Math.min(q.height, 720) } }).catch(() => {}))
    this.state.localScreen
      ?.getVideoTracks()
      .forEach(
        (t) =>
          void t
            .applyConstraints({ frameRate: { ideal: q.frameRate }, width: { ideal: q.width }, height: { ideal: q.height } })
            .catch(() => {}),
      )
    this.links.forEach((link) => void this.applyEncodings(link))
  }

  private stopLocalTracks() {
    const tracks = [...(this.state.localCamera?.getTracks() ?? []), ...(this.state.localScreen?.getTracks() ?? [])]
    tracks.forEach((track) => {
      track.stop()
      this.detachTrack(track)
    })
  }

  private currentStreamKind(): StreamKind {
    if (!this.state.live) return 'none'
    const facecam = !!this.state.localCamera?.getVideoTracks().length && this.state.cameraOn
    if (this.state.localScreen) return facecam ? 'screen+camera' : 'screen'
    return facecam ? 'camera' : 'none'
  }

  private publishStreamKind() {
    return this.patchSelf({ streamKind: this.currentStreamKind() })
  }

  private async patchSelf(update: { muted?: boolean; streamKind?: StreamKind }) {
    if (!this.secret) return
    try {
      const { self } = await updatePeer(this.matchId, this.secret, update)
      this.set({ self })
    } catch {
      // The next peers snapshot reconciles state; a failed status patch must not interrupt the broadcast.
    }
  }

  /* ---------- Peer connections ---------- */

  private handlePeers({ peers, viewerCount }: PeersSnapshot) {
    const selfId = this.state.self?.peerId
    const self = peers.find((p) => p.peerId === selfId) ?? this.state.self
    const others = peers.filter((p) => p.peerId !== selfId)
    this.set({ peers: others, self, viewerCount })
    this.syncLinks(others)
  }

  private shouldLink(other: PublicPeer) {
    return this.isCompetitor || other.role === 'competitor'
  }

  private syncLinks(others: PublicPeer[]) {
    const wanted = new Set(others.filter((p) => this.shouldLink(p)).map((p) => p.peerId))
    wanted.forEach((id) => {
      if (!this.links.has(id)) this.createLink(id)
    })
    this.links.forEach((_, id) => {
      if (!wanted.has(id)) this.closeLink(id)
    })
  }

  private createLink(peerId: string) {
    const selfId = this.state.self!.peerId
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' })
    const link: PeerLink = {
      peerId,
      pc,
      polite: selfId < peerId,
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
        if (pc.localDescription) this.send(peerId, 'offer', pc.localDescription.toJSON())
      } catch (error) {
        console.error('[live] negotiation failed', error)
      } finally {
        link.makingOffer = false
      }
    }
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send(peerId, 'ice', candidate.toJSON())
    }
    pc.ontrack = ({ track, streams }) => {
      const stream = streams[0] ?? new MediaStream([track])
      link.remoteStreams.set(stream.id, stream)
      stream.onremovetrack = () => {
        if (stream.getTracks().length === 0) link.remoteStreams.delete(stream.id)
        this.updateRemote(link)
      }
      this.updateRemote(link)
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce()
      if (pc.connectionState === 'connected') void this.applyEncodings(link)
      this.updateLinkHealth(peerId, { connection: pc.connectionState })
    }

    this.updateLinkHealth(peerId, { connection: pc.connectionState })
    if (this.isCompetitor && this.state.live) this.attachLocal(link)
    return link
  }

  private closeLink(peerId: string) {
    const link = this.links.get(peerId)
    if (!link) return
    link.pc.close()
    this.links.delete(peerId)
    const remotes = { ...this.state.remotes }
    const links = { ...this.state.links }
    delete remotes[peerId]
    delete links[peerId]
    this.set({ remotes, links })
  }

  private attachLocal(link: PeerLink) {
    const meta: StreamMeta = { streams: {} }
    const streams: [MediaStream | undefined, 'screen' | 'camera'][] = [
      [this.state.localScreen, 'screen'],
      [this.state.localCamera, 'camera'],
    ]
    for (const [stream, kind] of streams) {
      if (!stream) continue
      meta.streams[stream.id] = kind
      for (const track of stream.getTracks()) {
        if (!link.senders.has(track)) link.senders.set(track, link.pc.addTrack(track, stream))
      }
    }
    this.send(link.peerId, 'meta', meta)
    void this.applyEncodings(link)
  }

  private detachTrack(track: MediaStreamTrack) {
    this.links.forEach((link) => {
      const sender = link.senders.get(track)
      if (!sender) return
      if (link.pc.signalingState !== 'closed') link.pc.removeTrack(sender)
      link.senders.delete(track)
    })
  }

  private async applyEncodings(link: PeerLink) {
    const q = preset(this.state.quality)
    for (const [track, sender] of link.senders) {
      if (track.kind !== 'video') continue
      const params = sender.getParameters()
      if (!params.encodings?.length) continue
      const isScreen = !!this.state.localScreen?.getVideoTracks().includes(track)
      params.encodings[0].maxBitrate = (isScreen ? q.screenKbps : q.cameraKbps) * 1000
      params.encodings[0].maxFramerate = isScreen ? q.frameRate : 30
      await sender.setParameters(params).catch(() => {})
    }
  }

  private send(to: string, type: SignalType, payload: unknown) {
    if (!this.secret) return
    sendSignal(this.matchId, this.secret, to, type, payload).catch((error) => {
      console.error(`[live] failed to send ${type}`, error)
    })
  }

  private handleSignal(signal: SignalEnvelope) {
    const link = this.links.get(signal.from) ?? this.createLink(signal.from)
    link.queue = link.queue.then(() => this.processSignal(link, signal)).catch((error) => {
      console.error('[live] failed to apply signal', error)
    })
  }

  private async processSignal(link: PeerLink, { type, payload }: SignalEnvelope) {
    const { pc } = link
    if (type === 'meta') {
      const streams = (payload as StreamMeta)?.streams
      if (streams && typeof streams === 'object') {
        link.remoteKinds = streams
        // A stream that is no longer listed (for example a stopped screen share) is gone.
        for (const id of [...link.remoteStreams.keys()]) {
          if (!(id in streams)) link.remoteStreams.delete(id)
        }
      }
      this.updateRemote(link)
      return
    }
    if (type === 'ice') {
      const candidate = payload as RTCIceCandidateInit
      if (!candidate || typeof candidate.candidate !== 'string') return
      if (!pc.remoteDescription) {
        link.pendingIce.push(candidate)
        return
      }
      try {
        await pc.addIceCandidate(candidate)
      } catch (error) {
        if (!link.ignoreOffer) console.warn('[live] addIceCandidate failed', error)
      }
      return
    }

    const description = payload as RTCSessionDescriptionInit
    if (!description || typeof description.sdp !== 'string') return
    // A duplicate or late answer (for example after a reconnect replay) has no pending offer to attach to.
    if (type === 'answer' && pc.signalingState !== 'have-local-offer') return
    const offerCollision = type === 'offer' && (link.makingOffer || pc.signalingState !== 'stable')
    link.ignoreOffer = !link.polite && offerCollision
    if (link.ignoreOffer) return
    if (offerCollision && link.polite && pc.signalingState !== 'stable') {
      await pc.setLocalDescription({ type: 'rollback' }).catch(() => undefined)
    }

    await pc.setRemoteDescription(description)
    for (const candidate of link.pendingIce.splice(0)) {
      try {
        await pc.addIceCandidate(candidate)
      } catch {
        // The peer may have left while candidates were queued.
      }
    }
    if (type === 'offer') {
      await pc.setLocalDescription()
      if (pc.localDescription) this.send(link.peerId, 'answer', pc.localDescription.toJSON())
    }
  }

  private updateRemote(link: PeerLink) {
    const feed: RemoteFeed = {}
    for (const [id, stream] of [...link.remoteStreams]) {
      const liveTracks = stream.getTracks().filter((t) => t.readyState === 'live')
      if (!liveTracks.length) {
        link.remoteStreams.delete(id)
        continue
      }
      const kind = link.remoteKinds[id] ?? (feed.camera ? 'screen' : 'camera')
      if (kind === 'screen' && !liveTracks.some((t) => t.kind === 'video')) continue
      feed[kind] = stream
    }
    this.set({ remotes: { ...this.state.remotes, [link.peerId]: feed } })
  }

  private updateLinkHealth(peerId: string, patch: Partial<LinkHealth>) {
    const current = this.state.links[peerId] ?? { connection: 'new' as const, level: 'connecting' as const }
    const next = { ...current, ...patch }
    next.level = healthFrom(next.connection, next.rttMs, next.lossPct)
    this.set({ links: { ...this.state.links, [peerId]: next } })
  }

  private async collectStats() {
    for (const link of this.links.values()) {
      if (link.pc.connectionState !== 'connected') continue
      const report = await link.pc.getStats().catch(() => null)
      if (!report) continue

      let selectedPairId: string | undefined
      let rttMs: number | undefined
      let bytesOut = 0
      let bytesIn = 0
      let lost = 0
      let received = 0
      let remoteFractionLost: number | undefined
      let resolution: string | undefined

      report.forEach((s) => {
        if (s.type === 'transport' && s.selectedCandidatePairId) selectedPairId = s.selectedCandidatePairId
      })
      report.forEach((s) => {
        if (s.type === 'candidate-pair' && (s.id === selectedPairId || (!selectedPairId && s.nominated && s.state === 'succeeded'))) {
          if (typeof s.currentRoundTripTime === 'number') rttMs = Math.round(s.currentRoundTripTime * 1000)
        } else if (s.type === 'outbound-rtp') {
          bytesOut += s.bytesSent ?? 0
        } else if (s.type === 'inbound-rtp') {
          bytesIn += s.bytesReceived ?? 0
          lost += s.packetsLost ?? 0
          received += s.packetsReceived ?? 0
          if (s.kind === 'video' && s.frameHeight) {
            const fps = s.framesPerSecond ? ` · ${Math.round(s.framesPerSecond)}fps` : ''
            const label = `${s.frameHeight}p${fps}`
            if (!resolution || s.frameHeight > Number.parseInt(resolution)) resolution = label
          }
        } else if (s.type === 'remote-inbound-rtp' && typeof s.fractionLost === 'number') {
          remoteFractionLost = Math.max(remoteFractionLost ?? 0, s.fractionLost)
        }
      })

      const now = performance.now()
      const prev = link.prev
      link.prev = { at: now, bytesOut, bytesIn, lost, received }
      if (!prev) {
        this.updateLinkHealth(link.peerId, { rttMs, resolution })
        continue
      }
      const seconds = (now - prev.at) / 1000
      const dLost = lost - prev.lost
      const dReceived = received - prev.received
      const lossPct =
        dLost + dReceived > 0
          ? Math.max(0, (dLost / (dLost + dReceived)) * 100)
          : remoteFractionLost !== undefined
            ? remoteFractionLost * 100
            : 0

      this.updateLinkHealth(link.peerId, {
        rttMs,
        lossPct: Math.round(lossPct * 10) / 10,
        kbpsOut: Math.round(((bytesOut - prev.bytesOut) * 8) / 1000 / seconds),
        kbpsIn: Math.round(((bytesIn - prev.bytesIn) * 8) / 1000 / seconds),
        resolution,
      })
    }
  }
}
