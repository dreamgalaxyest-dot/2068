/**
 * Shared Friend FaceTime types and pure call rules. No server imports, so both the API layer and the
 * browser call engine use the same status names and transition rules.
 */

export type CallKind = 'video' | 'audio'
export type CallStatus = 'ringing' | 'accepted' | 'connecting' | 'connected' | 'declined' | 'missed' | 'ended' | 'failed'
export type CallAction = 'accept' | 'decline' | 'cancel' | 'end' | 'fail' | 'connect'
export type SignalType = 'offer' | 'answer' | 'ice'
export type CallRole = 'caller' | 'callee'

export type FriendCallPeer = {
  userId: string
  tag: string
  avatar: string
  micOn: boolean
  cameraOn: boolean
}

export type FriendCall = {
  id: string
  kind: CallKind
  status: CallStatus
  callerId: string
  calleeId: string
  createdAt: string
  acceptedAt: string | null
  connectedAt: string | null
  endedAt: string | null
  endReason: string | null
  endedBy: string | null
  caller: FriendCallPeer
  callee: FriendCallPeer
}

export type FriendCallSignal = { id: number; from: string; type: SignalType; payload: unknown }

export type FriendCallSettings = { dnd: boolean; allowVideo: boolean; allowAudio: boolean }

export type FriendCallOutcome = 'missed' | 'declined' | 'cancelled' | 'no_answer' | 'ended' | 'failed'

export type FriendCallHistoryItem = {
  id: string
  peer: { userId: string; tag: string; avatar: string }
  kind: CallKind
  direction: 'incoming' | 'outgoing'
  status: CallStatus
  endReason: string | null
  outcome: FriendCallOutcome
  at: string
  durationSeconds: number
}

export type BlockedPlayer = { userId: string; tag: string; avatar: string; blockedAt: string }

export const CALL_KINDS: CallKind[] = ['video', 'audio']
export const TERMINAL_STATUSES: CallStatus[] = ['declined', 'missed', 'ended', 'failed']
export const ACTIVE_STATUSES: CallStatus[] = ['ringing', 'accepted', 'connecting', 'connected']
export const IN_CALL_STATUSES: CallStatus[] = ['accepted', 'connecting', 'connected']

export function isTerminalStatus(status: CallStatus): boolean {
  return TERMINAL_STATUSES.includes(status)
}

export function isCallKind(value: unknown): value is CallKind {
  return value === 'video' || value === 'audio'
}

export function roleOf(call: Pick<FriendCall, 'callerId' | 'calleeId'>, userId: string): CallRole | null {
  if (call.callerId === userId) return 'caller'
  if (call.calleeId === userId) return 'callee'
  return null
}

export function peerIdOf(call: Pick<FriendCall, 'callerId' | 'calleeId'>, userId: string): string | null {
  const role = roleOf(call, userId)
  if (!role) return null
  return role === 'caller' ? call.calleeId : call.callerId
}

/** Signaling is only allowed while a call is answered and not yet ended. */
export function canSignal(status: CallStatus): boolean {
  return IN_CALL_STATUSES.includes(status)
}

export type TransitionResult = { ok: true; status: CallStatus; endReason?: string } | { ok: false; code: string; error: string }

/**
 * The only allowed state changes. Each action names who may use it, so the API can reject an
 * unauthorized accept/decline/cancel before it touches the database.
 */
export function transition(status: CallStatus, action: CallAction, role: CallRole): TransitionResult {
  if (isTerminalStatus(status)) {
    if ((action === 'end' || action === 'cancel') && (status === 'ended' || status === 'declined' || status === 'missed' || status === 'failed')) {
      // Ending a call that already ended is harmless and keeps hang-up idempotent.
      return { ok: true, status }
    }
    return { ok: false, code: 'call_ended', error: 'This call has ended.' }
  }
  if (action === 'accept') {
    if (role !== 'callee') return { ok: false, code: 'forbidden', error: 'Only the person being called can accept.' }
    if (status !== 'ringing') return { ok: false, code: 'invalid_state', error: 'This call was already answered.' }
    return { ok: true, status: 'accepted' }
  }
  if (action === 'decline') {
    if (role !== 'callee') return { ok: false, code: 'forbidden', error: 'Only the person being called can decline.' }
    if (status !== 'ringing') return { ok: false, code: 'invalid_state', error: 'This call was already answered.' }
    return { ok: true, status: 'declined', endReason: 'declined' }
  }
  if (action === 'cancel') {
    if (role !== 'caller') return { ok: false, code: 'forbidden', error: 'Only the caller can cancel a ringing call.' }
    if (status !== 'ringing') return { ok: false, code: 'invalid_state', error: 'This call was already answered.' }
    return { ok: true, status: 'ended', endReason: 'cancelled' }
  }
  if (action === 'connect') {
    if (status === 'connected') return { ok: true, status: 'connected' }
    if (status !== 'accepted' && status !== 'connecting') return { ok: false, code: 'invalid_state', error: 'The call is not ready to connect.' }
    return { ok: true, status: 'connected' }
  }
  if (action === 'end') {
    if (status === 'ringing') {
      if (role === 'caller') return { ok: true, status: 'ended', endReason: 'cancelled' }
      return { ok: false, code: 'invalid_state', error: 'Decline this call instead.' }
    }
    return { ok: true, status: 'ended', endReason: 'ended' }
  }
  // fail
  return { ok: true, status: 'failed', endReason: 'failed' }
}

/** How a finished call reads in the history list for one participant. */
export function outcomeFor(
  call: Pick<FriendCall, 'status' | 'endReason' | 'acceptedAt'>,
  direction: 'incoming' | 'outgoing',
): FriendCallOutcome {
  if (call.status === 'missed') return direction === 'incoming' ? 'missed' : 'no_answer'
  if (call.status === 'declined') return 'declined'
  if (call.status === 'failed') return 'failed'
  if (call.status === 'ended') {
    if (call.endReason === 'cancelled') return direction === 'outgoing' ? 'cancelled' : 'missed'
    if (!call.acceptedAt) return direction === 'incoming' ? 'missed' : 'no_answer'
    return 'ended'
  }
  return 'ended'
}

/** Reflects a media state change for one side of the call. */
export function withCallMedia(call: FriendCall, userId: string, media: { micOn?: boolean; cameraOn?: boolean }): FriendCall {
  const next: FriendCall = {
    ...call,
    caller: { ...call.caller },
    callee: { ...call.callee },
  }
  const peer = call.callerId === userId ? next.caller : call.calleeId === userId ? next.callee : null
  if (!peer) return call
  if (typeof media.micOn === 'boolean') peer.micOn = media.micOn
  if (typeof media.cameraOn === 'boolean') peer.cameraOn = media.cameraOn
  return next
}
