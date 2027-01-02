import 'server-only'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { areFriends } from '@/lib/social/friends'
import { namesFor } from '@/lib/social/names'
import { createNotifications } from '@/lib/notifications'
import {
  canSignal,
  isCallKind,
  isTerminalStatus,
  outcomeFor,
  peerIdOf,
  roleOf,
  transition,
  type BlockedPlayer,
  type CallAction,
  type CallKind,
  type CallStatus,
  type FriendCall,
  type FriendCallHistoryItem,
  type FriendCallPeer,
  type FriendCallSettings,
  type FriendCallSignal,
} from '@/lib/social/facetime-rules'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RING_TIMEOUT_SECONDS = 45
// Generous enough for mobile browsers that slow timers while the tab is in the background.
const ACTIVE_STALE_SECONDS = 60
const HEARTBEAT_WRITE_SECONDS = 3
const SIGNAL_TTL_SECONDS = 90
const MAX_OFFER_BYTES = 32_000
const MAX_ICE_BYTES = 2_000
const HISTORY_LIMIT = 60

type CallRow = {
  id: string
  caller_id: string
  callee_id: string
  kind: CallKind
  status: CallStatus
  created_at: Date
  accepted_at: Date | null
  connected_at: Date | null
  ended_at: Date | null
  ended_by: string | null
  end_reason: string | null
  caller_mic_on: boolean
  callee_mic_on: boolean
  caller_camera_on: boolean
  callee_camera_on: boolean
}

const CALL_COLUMNS = `id::text, caller_id, callee_id, kind, status, created_at, accepted_at, connected_at, ended_at,
  ended_by, end_reason, caller_mic_on, callee_mic_on, caller_camera_on, callee_camera_on`

async function hydrateCalls(rows: CallRow[]): Promise<FriendCall[]> {
  if (rows.length === 0) return []
  const names = await namesFor([...new Set(rows.flatMap((r) => [r.caller_id, r.callee_id]))])
  const peer = (userId: string, micOn: boolean, cameraOn: boolean): FriendCallPeer => ({
    userId,
    tag: names.get(userId)?.tag ?? 'player',
    avatar: names.get(userId)?.avatar ?? '',
    micOn,
    cameraOn,
  })
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    callerId: row.caller_id,
    calleeId: row.callee_id,
    createdAt: row.created_at.toISOString(),
    acceptedAt: row.accepted_at ? row.accepted_at.toISOString() : null,
    connectedAt: row.connected_at ? row.connected_at.toISOString() : null,
    endedAt: row.ended_at ? row.ended_at.toISOString() : null,
    endReason: row.end_reason,
    endedBy: row.ended_by,
    caller: peer(row.caller_id, row.caller_mic_on, row.caller_camera_on),
    callee: peer(row.callee_id, row.callee_mic_on, row.callee_camera_on),
  }))
}

async function loadCallRow(callId: string): Promise<CallRow | null> {
  if (!UUID.test(callId)) return null
  const { rows } = await pool.query<CallRow>(`select ${CALL_COLUMNS} from friend_calls where id = $1 limit 1`, [callId])
  return rows[0] ?? null
}

async function authorizeCall(callId: string, userId: string): Promise<CallRow> {
  const call = await loadCallRow(callId)
  if (!call) throw new FintechError(404, 'This call does not exist.', 'not_found')
  if (call.caller_id !== userId && call.callee_id !== userId) {
    throw new FintechError(403, 'You are not part of this call.', 'forbidden')
  }
  return call
}

/**
 * Closes calls whose heartbeat stopped:
 * - an unanswered ring expires after 45s → missed (a closed caller tab also sends end/cancel on pagehide)
 * - an accepted/connected call where either side stopped polling for 60s → ended (connection lost)
 * Sends one missed-call notification to the callee.
 */
export async function expireStaleFriendCalls() {
  const missed = await pool.query<{ id: string; caller_id: string; callee_id: string }>(
    `update friend_calls
        set status = 'missed', ended_at = now(), end_reason = 'timeout'
      where status = 'ringing' and created_at < now() - make_interval(secs => $1)
      returning id::text, caller_id, callee_id`,
    [RING_TIMEOUT_SECONDS],
  )
  if (missed.rowCount) {
    await pool.query(`delete from friend_call_signals where call_id = any($1::uuid[])`, [missed.rows.map((r) => r.id)])
    const names = await namesFor([...new Set(missed.rows.map((r) => r.caller_id))])
    await createNotifications(
      missed.rows.map((row) => ({
        userId: row.callee_id,
        type: 'friend_call' as const,
        title: 'Missed FaceTime call',
        message: `${names.get(row.caller_id)?.tag ?? 'A friend'} called you on FaceTime.`,
        link: '/orbit?tab=calls',
      })),
    ).catch(() => 0)
  }
  const lost = await pool.query<{ id: string }>(
    `update friend_calls
        set status = 'ended', ended_at = now(), end_reason = 'connection_lost'
      where status in ('accepted', 'connecting', 'connected')
        and (
          caller_seen_at < now() - make_interval(secs => $1)
          or coalesce(callee_seen_at, accepted_at, created_at) < now() - make_interval(secs => $1)
        )
      returning id::text`,
    [ACTIVE_STALE_SECONDS],
  )
  if (lost.rowCount) {
    await pool.query(`delete from friend_call_signals where call_id = any($1::uuid[])`, [lost.rows.map((r) => r.id)])
  }
  await pool.query(`delete from friend_call_signals where created_at < now() - make_interval(secs => $1)`, [SIGNAL_TTL_SECONDS])
}

/* ---------- Settings & blocks ---------- */

export async function getFriendCallSettings(userId: string): Promise<FriendCallSettings> {
  const { rows } = await pool.query<{ dnd: boolean; allow_video: boolean; allow_audio: boolean }>(
    `select dnd, allow_video, allow_audio from friend_call_settings where user_id = $1`,
    [userId],
  )
  const row = rows[0]
  return { dnd: row?.dnd ?? false, allowVideo: row?.allow_video ?? true, allowAudio: row?.allow_audio ?? true }
}

export async function setFriendCallSettings(userId: string, input: Partial<FriendCallSettings>): Promise<FriendCallSettings> {
  const current = await getFriendCallSettings(userId)
  const next: FriendCallSettings = {
    dnd: typeof input.dnd === 'boolean' ? input.dnd : current.dnd,
    allowVideo: typeof input.allowVideo === 'boolean' ? input.allowVideo : current.allowVideo,
    allowAudio: typeof input.allowAudio === 'boolean' ? input.allowAudio : current.allowAudio,
  }
  await pool.query(
    `insert into friend_call_settings (user_id, dnd, allow_video, allow_audio, updated_at)
     values ($1, $2, $3, $4, now())
     on conflict (user_id) do update set dnd = excluded.dnd, allow_video = excluded.allow_video,
       allow_audio = excluded.allow_audio, updated_at = now()`,
    [userId, next.dnd, next.allowVideo, next.allowAudio],
  )
  return next
}

async function isBlockedBetween(a: string, b: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    `select 1 from user_blocks
      where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1) limit 1`,
    [a, b],
  )
  return Boolean(rowCount)
}

export async function listBlockedPlayers(userId: string): Promise<BlockedPlayer[]> {
  const { rows } = await pool.query<{ blocked_id: string; created_at: Date }>(
    `select blocked_id, created_at from user_blocks where blocker_id = $1 order by created_at desc limit 200`,
    [userId],
  )
  const names = await namesFor(rows.map((r) => r.blocked_id))
  return rows.map((r) => ({
    userId: r.blocked_id,
    tag: names.get(r.blocked_id)?.tag ?? 'player',
    avatar: names.get(r.blocked_id)?.avatar ?? '',
    blockedAt: r.created_at.toISOString(),
  }))
}

export async function blockPlayer(userId: string, targetId: string) {
  if (!targetId) throw new FintechError(400, 'Pick a player to block.', 'invalid_input')
  if (userId === targetId) throw new FintechError(400, 'You cannot block yourself.', 'invalid_input')
  await pool.query(`insert into user_blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing`, [userId, targetId])
}

export async function unblockPlayer(userId: string, targetId: string) {
  await pool.query(`delete from user_blocks where blocker_id = $1 and blocked_id = $2`, [userId, targetId])
}

/* ---------- Starting a call ---------- */

export async function startFriendCall(callerId: string, calleeId: string, kind: CallKind): Promise<FriendCall> {
  if (!isCallKind(kind)) throw new FintechError(400, 'Pick a video or voice call.', 'invalid_input')
  if (!calleeId || callerId === calleeId) throw new FintechError(400, 'You cannot call yourself.', 'invalid_input')
  await expireStaleFriendCalls().catch(() => undefined)

  if (!(await areFriends(callerId, calleeId))) {
    throw new FintechError(403, 'You can only FaceTime accepted friends.', 'not_friends')
  }
  if (await isBlockedBetween(callerId, calleeId)) {
    throw new FintechError(403, 'You cannot call this player.', 'blocked')
  }
  const settings = await getFriendCallSettings(calleeId)
  const calleeName = (await namesFor([calleeId])).get(calleeId)?.tag ?? 'This player'
  if (settings.dnd) {
    throw new FintechError(409, `${calleeName} is not taking calls right now.`, 'unavailable')
  }
  if ((kind === 'video' && !settings.allowVideo) || (kind === 'audio' && !settings.allowAudio)) {
    throw new FintechError(
      409,
      kind === 'video' ? `${calleeName} is not taking video calls right now.` : `${calleeName} is not taking voice calls right now.`,
      'unavailable',
    )
  }

  const client = await pool.connect()
  try {
    await client.query('begin')
    // Serialize concurrent starts for both users so two calls cannot be created at the same moment.
    for (const id of [callerId, calleeId].sort()) {
      await client.query(`select pg_advisory_xact_lock(hashtext('friend_call'), hashtext($1))`, [id])
    }
    const active = await client.query<{ id: string; caller_id: string; callee_id: string }>(
      `select id::text, caller_id, callee_id from friend_calls
        where status in ('ringing', 'accepted', 'connecting', 'connected')
          and (caller_id = any($1::text[]) or callee_id = any($1::text[]))
        limit 1`,
      [[callerId, calleeId]],
    )
    if (active.rows[0]) {
      const row = active.rows[0]
      if (row.caller_id === callerId || row.callee_id === callerId) {
        throw new FintechError(409, 'You are already in a call.', 'already_in_call')
      }
      throw new FintechError(409, `${calleeName} is on another call.`, 'busy')
    }
    const created = await client.query<{ id: string }>(
      `insert into friend_calls (caller_id, callee_id, kind, caller_seen_at) values ($1, $2, $3, now()) returning id::text`,
      [callerId, calleeId, kind],
    )
    await client.query('commit')
    const row = await loadCallRow(created.rows[0].id)
    if (!row) throw new FintechError(500, 'Could not start the call.', 'server_error')
    return (await hydrateCalls([row]))[0]
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/* ---------- Ringing / active state for the caller's browser ---------- */

export async function getFriendCallState(userId: string): Promise<{
  incoming: FriendCall | null
  active: FriendCall | null
  settings: FriendCallSettings
}> {
  await expireStaleFriendCalls().catch(() => undefined)
  const [incomingRes, activeRes, settings] = await Promise.all([
    pool.query<CallRow>(`select ${CALL_COLUMNS} from friend_calls where callee_id = $1 and status = 'ringing' order by created_at desc limit 1`, [userId]),
    // Outgoing ringing, or any answered call I am in. Incoming ringing is reported separately.
    pool.query<CallRow>(
      `select ${CALL_COLUMNS} from friend_calls
        where (caller_id = $1 or callee_id = $1)
          and status in ('ringing', 'accepted', 'connecting', 'connected')
          and not (callee_id = $1 and status = 'ringing')
        order by created_at desc limit 1`,
      [userId],
    ),
    getFriendCallSettings(userId),
  ])
  const [incoming] = await hydrateCalls(incomingRes.rows)
  const [active] = await hydrateCalls(activeRes.rows)
  return { incoming: incoming ?? null, active: active ?? null, settings }
}

/** Authorized poll for one call: returns the call and the caller's queued signals, and bumps the heartbeat. */
export async function getFriendCallForUser(
  callId: string,
  userId: string,
  afterId = 0,
): Promise<{ call: FriendCall; signals: FriendCallSignal[] }> {
  let row = await authorizeCall(callId, userId)
  if (!isTerminalStatus(row.status)) {
    await expireStaleFriendCalls().catch(() => undefined)
    row = (await loadCallRow(callId)) ?? row
  }
  if (!isTerminalStatus(row.status)) {
    // Write the heartbeat at most every few seconds, not on every 600ms poll.
    if (row.caller_id === userId) {
      await pool.query(
        `update friend_calls set caller_seen_at = now() where id = $1 and caller_seen_at < now() - make_interval(secs => $2)`,
        [callId, HEARTBEAT_WRITE_SECONDS],
      )
    } else {
      await pool.query(
        `update friend_calls set callee_seen_at = now()
          where id = $1 and (callee_seen_at is null or callee_seen_at < now() - make_interval(secs => $2))`,
        [callId, HEARTBEAT_WRITE_SECONDS],
      )
    }
  }
  // Signals stay until the TTL cleanup so a lost poll response does not drop an offer or a candidate.
  // The client's `after` cursor prevents duplicates once a response arrives.
  const { rows: signalRows } = await pool.query<{ id: string; from_user: string; type: FriendCallSignal['type']; payload: unknown }>(
    `select id::text, from_user, type, payload from friend_call_signals
      where call_id = $1 and to_user = $2 and id > $3
      order by id asc limit 100`,
    [callId, userId, Number.isFinite(afterId) && afterId > 0 ? afterId : 0],
  )
  const [call] = await hydrateCalls([row])
  return {
    call,
    signals: signalRows.map((r) => ({ id: Number(r.id), from: r.from_user, type: r.type, payload: r.payload })),
  }
}

/* ---------- Call actions ---------- */

export async function actOnFriendCall(callId: string, userId: string, action: CallAction): Promise<FriendCall> {
  let row = await authorizeCall(callId, userId)
  if (!isTerminalStatus(row.status)) {
    await expireStaleFriendCalls().catch(() => undefined)
    row = (await loadCallRow(callId)) ?? row
  }
  const role = roleOf({ callerId: row.caller_id, calleeId: row.callee_id }, userId)
  if (!role) throw new FintechError(403, 'You are not part of this call.', 'forbidden')
  const result = transition(row.status, action, role)
  if (!result.ok) {
    if (result.code === 'call_ended' && (action === 'end' || action === 'cancel')) {
      return (await hydrateCalls([row]))[0]
    }
    throw new FintechError(result.code === 'call_ended' ? 409 : result.code === 'forbidden' ? 403 : 409, result.error, result.code)
  }
  if (result.status === row.status && !result.endReason) {
    return (await hydrateCalls([row]))[0]
  }
  const terminal = isTerminalStatus(result.status)
  const sets: string[] = ['status = $2']
  const values: unknown[] = [callId, result.status]
  if (result.status === 'accepted') {
    sets.push('accepted_at = coalesce(accepted_at, now())', 'callee_seen_at = now()', 'caller_seen_at = now()')
  }
  if (result.status === 'connected') sets.push('connected_at = coalesce(connected_at, now())')
  if (terminal) {
    sets.push('ended_at = now()', 'ended_by = $3')
    values.push(userId)
    sets.push('end_reason = $4')
    values.push(result.endReason ?? result.status)
    sets.push(`caller_seen_at = now()`, `callee_seen_at = coalesce(callee_seen_at, now())`)
  }
  await pool.query(`update friend_calls set ${sets.join(', ')} where id = $1`, values)
  if (terminal) {
    await pool.query(`delete from friend_call_signals where call_id = $1`, [callId])
  }
  const fresh = await loadCallRow(callId)
  if (!fresh) throw new FintechError(404, 'This call does not exist.', 'not_found')
  return (await hydrateCalls([fresh]))[0]
}

export async function updateFriendCallMedia(
  callId: string,
  userId: string,
  media: { micOn?: boolean; cameraOn?: boolean },
): Promise<void> {
  if (typeof media.micOn !== 'boolean' && typeof media.cameraOn !== 'boolean') return
  const row = await authorizeCall(callId, userId)
  const prefix = row.caller_id === userId ? 'caller' : 'callee'
  await pool.query(
    `update friend_calls
        set ${prefix}_mic_on = coalesce($3, ${prefix}_mic_on),
            ${prefix}_camera_on = coalesce($4, ${prefix}_camera_on)
      where id = $1 and (caller_id = $2 or callee_id = $2)`,
    [callId, userId, typeof media.micOn === 'boolean' ? media.micOn : null, typeof media.cameraOn === 'boolean' ? media.cameraOn : null],
  )
}

/* ---------- WebRTC signaling ---------- */

export async function postFriendCallSignal(
  callId: string,
  from: string,
  input: { type: FriendCallSignal['type']; payload: unknown },
): Promise<{ id: number }> {
  const row = await authorizeCall(callId, from)
  if (!canSignal(row.status)) throw new FintechError(409, 'The call is not connected yet.', 'call_not_ready')
  const to = peerIdOf({ callerId: row.caller_id, calleeId: row.callee_id }, from)
  if (!to) throw new FintechError(403, 'You are not part of this call.', 'forbidden')
  if (input.type !== 'offer' && input.type !== 'answer' && input.type !== 'ice') {
    throw new FintechError(400, 'Invalid signal type.', 'invalid_input')
  }
  const payload = input.payload as Record<string, unknown> | null
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new FintechError(400, 'Invalid signal payload.', 'invalid_input')
  }
  const size = JSON.stringify(payload).length
  if (input.type === 'ice') {
    if (typeof payload.candidate !== 'string') throw new FintechError(400, 'Invalid signal payload.', 'invalid_input')
    if (size > MAX_ICE_BYTES) throw new FintechError(413, 'Signal too large.', 'invalid_input')
  } else {
    if (payload.type !== input.type || typeof payload.sdp !== 'string') {
      throw new FintechError(400, 'Invalid signal payload.', 'invalid_input')
    }
    if (size > MAX_OFFER_BYTES) throw new FintechError(413, 'Signal too large.', 'invalid_input')
  }
  const { rows } = await pool.query<{ id: string }>(
    `insert into friend_call_signals (call_id, from_user, to_user, type, payload) values ($1, $2, $3, $4, $5::jsonb) returning id::text`,
    [callId, from, to, input.type, JSON.stringify(payload)],
  )
  return { id: Number(rows[0].id) }
}

/* ---------- History ---------- */

export async function listFriendCallHistory(userId: string): Promise<FriendCallHistoryItem[]> {
  await expireStaleFriendCalls().catch(() => undefined)
  const { rows } = await pool.query<CallRow>(
    `select ${CALL_COLUMNS} from friend_calls
      where (caller_id = $1 or callee_id = $1) and status in ('declined', 'missed', 'ended', 'failed')
      order by created_at desc limit $2`,
    [userId, HISTORY_LIMIT],
  )
  const calls = await hydrateCalls(rows)
  return calls.map((call) => {
    const outgoing = call.callerId === userId
    const peer = outgoing ? call.callee : call.caller
    const start = call.acceptedAt ? new Date(call.acceptedAt).getTime() : NaN
    const end = call.endedAt ? new Date(call.endedAt).getTime() : Date.now()
    const durationSeconds = Number.isFinite(start) ? Math.max(0, Math.floor((end - start) / 1000)) : 0
    return {
      id: call.id,
      peer: { userId: peer.userId, tag: peer.tag, avatar: peer.avatar },
      kind: call.kind,
      direction: outgoing ? 'outgoing' : 'incoming',
      status: call.status,
      endReason: call.endReason,
      outcome: outcomeFor(call, outgoing ? 'outgoing' : 'incoming'),
      at: call.createdAt,
      durationSeconds,
    }
  })
}
