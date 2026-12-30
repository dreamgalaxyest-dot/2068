import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  canSignal,
  isTerminalStatus,
  outcomeFor,
  peerIdOf,
  roleOf,
  TERMINAL_STATUSES,
  transition,
  withCallMedia,
  type CallStatus,
  type FriendCall,
} from '../lib/social/facetime-rules'

const root = process.cwd()

test('accept is callee-only and only from ringing', () => {
  assert.deepEqual(transition('ringing', 'accept', 'callee'), { ok: true, status: 'accepted' })
  assert.equal(transition('ringing', 'accept', 'caller').ok, false)
  assert.equal(transition('accepted', 'accept', 'callee').ok, false)
  assert.equal(transition('ended', 'accept', 'callee').ok, false)
})

test('decline is callee-only and ends as declined', () => {
  assert.deepEqual(transition('ringing', 'decline', 'callee'), { ok: true, status: 'declined', endReason: 'declined' })
  assert.equal(transition('ringing', 'decline', 'caller').ok, false)
})

test('cancel is caller-only while ringing and never accepted-looking', () => {
  assert.deepEqual(transition('ringing', 'cancel', 'caller'), { ok: true, status: 'ended', endReason: 'cancelled' })
  assert.equal(transition('ringing', 'cancel', 'callee').ok, false)
  assert.equal(transition('accepted', 'cancel', 'caller').ok, false)
})

test('connect moves accepted or connecting to connected, and is idempotent once connected', () => {
  assert.deepEqual(transition('accepted', 'connect', 'caller'), { ok: true, status: 'connected' })
  assert.deepEqual(transition('connecting', 'connect', 'callee'), { ok: true, status: 'connected' })
  assert.deepEqual(transition('connected', 'connect', 'callee'), { ok: true, status: 'connected' })
  assert.equal(transition('ringing', 'connect', 'caller').ok, false)
  assert.equal(transition('ended', 'connect', 'caller').ok, false)
})

test('either participant can end an answered call; ringing callee cannot end (must decline)', () => {
  for (const status of ['accepted', 'connecting', 'connected'] as CallStatus[]) {
    assert.deepEqual(transition(status, 'end', 'caller'), { ok: true, status: 'ended', endReason: 'ended' })
    assert.deepEqual(transition(status, 'end', 'callee'), { ok: true, status: 'ended', endReason: 'ended' })
  }
  assert.equal(transition('ringing', 'end', 'callee').ok, false)
  assert.deepEqual(transition('ringing', 'end', 'caller'), { ok: true, status: 'ended', endReason: 'cancelled' })
})

test('hanging up an already ended call is idempotent, nothing else is allowed on terminal states', () => {
  for (const status of TERMINAL_STATUSES) {
    assert.equal(transition(status, 'accept', 'callee').ok, false)
    assert.equal(transition(status, 'decline', 'callee').ok, false)
    assert.equal(transition(status, 'connect', 'caller').ok, false)
    assert.equal(transition(status, 'fail', 'caller').ok, false)
    const end = transition(status, 'end', 'caller')
    assert.equal(end.ok, true)
    assert.equal(end.ok && end.status, status)
  }
})

test('terminal statuses are only the four closed outcomes', () => {
  for (const status of ['ringing', 'accepted', 'connecting', 'connected'] as CallStatus[]) assert.equal(isTerminalStatus(status), false)
  for (const status of ['declined', 'missed', 'ended', 'failed'] as CallStatus[]) assert.equal(isTerminalStatus(status), true)
})

test('signaling is allowed only after accept and before the call closes', () => {
  assert.equal(canSignal('ringing'), false)
  assert.equal(canSignal('accepted'), true)
  assert.equal(canSignal('connecting'), true)
  assert.equal(canSignal('connected'), true)
  for (const status of TERMINAL_STATUSES) assert.equal(canSignal(status), false)
})

test('authorization helpers reject users who are not participants', () => {
  const call = { callerId: 'alice', calleeId: 'bob' }
  assert.equal(roleOf(call, 'alice'), 'caller')
  assert.equal(roleOf(call, 'bob'), 'callee')
  assert.equal(roleOf(call, 'mallory'), null)
  assert.equal(peerIdOf(call, 'alice'), 'bob')
  assert.equal(peerIdOf(call, 'bob'), 'alice')
  assert.equal(peerIdOf(call, 'mallory'), null)
})

test('history outcome maps missed, declined, cancelled and connected calls', () => {
  assert.equal(outcomeFor({ status: 'missed', endReason: 'timeout', acceptedAt: null }, 'incoming'), 'missed')
  assert.equal(outcomeFor({ status: 'missed', endReason: 'timeout', acceptedAt: null }, 'outgoing'), 'no_answer')
  assert.equal(outcomeFor({ status: 'declined', endReason: 'declined', acceptedAt: null }, 'outgoing'), 'declined')
  assert.equal(outcomeFor({ status: 'ended', endReason: 'cancelled', acceptedAt: null }, 'outgoing'), 'cancelled')
  // The callee never answered a cancelled ring, so it reads as a missed call for them.
  assert.equal(outcomeFor({ status: 'ended', endReason: 'cancelled', acceptedAt: null }, 'incoming'), 'missed')
  assert.equal(outcomeFor({ status: 'ended', endReason: 'ended', acceptedAt: '2026-01-01T00:00:00Z' }, 'incoming'), 'ended')
  assert.equal(outcomeFor({ status: 'failed', endReason: 'failed', acceptedAt: null }, 'outgoing'), 'failed')
})

test('media flags update only the matching participant', () => {
  const call: FriendCall = {
    id: 'c1',
    kind: 'video',
    status: 'connected',
    callerId: 'alice',
    calleeId: 'bob',
    createdAt: '2026-01-01T00:00:00Z',
    acceptedAt: '2026-01-01T00:00:01Z',
    connectedAt: '2026-01-01T00:00:02Z',
    endedAt: null,
    endReason: null,
    endedBy: null,
    caller: { userId: 'alice', tag: 'Alice', avatar: '', micOn: true, cameraOn: true },
    callee: { userId: 'bob', tag: 'Bob', avatar: '', micOn: true, cameraOn: true },
  }
  const next = withCallMedia(call, 'bob', { micOn: false })
  assert.equal(next.callee.micOn, false)
  assert.equal(next.caller.micOn, true)
  assert.equal(next.callee.cameraOn, true)
  assert.equal(call.callee.micOn, true, 'the input call is not mutated')
  assert.equal(withCallMedia(call, 'mallory', { micOn: false }), call)
})

test('Friend FaceTime code never imports competitive match or matchmaking modules', () => {
  const files = [
    'lib/social/facetime.ts',
    'lib/social/facetime-rules.ts',
    'app/api/facetime/state/route.ts',
    'app/api/facetime/calls/route.ts',
    'app/api/facetime/calls/[callId]/route.ts',
    'app/api/facetime/settings/route.ts',
    'app/api/facetime/blocks/route.ts',
    'components/facetime/facetime-controller.ts',
    'components/facetime/facetime-layer.tsx',
    'components/facetime/facetime-provider.tsx',
    'components/facetime/facetime-call-button.tsx',
    'components/facetime/facetime-home.tsx',
  ]
  const forbidden = [
    '@/lib/matchmaking',
    '@/lib/queue',
    '@/lib/matches',
    '@/lib/arena/match',
    '@/lib/live/live-session',
    'match_tickets',
    'matchmaking_queue',
    'createMatch',
    'startMatchmaking',
    'orbit_calls',
  ]
  for (const file of files) {
    const source = readFileSync(path.join(root, file), 'utf8')
    for (const token of forbidden) {
      assert.equal(source.includes(token), false, `${file} must not reference ${token}`)
    }
  }
})

test('migration 021 defines the independent friend call tables and all required statuses', () => {
  const sql = readFileSync(path.join(root, '021-friend-facetime.sql'), 'utf8')
  for (const table of ['friend_calls', 'friend_call_signals', 'friend_call_settings', 'user_blocks']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`, 'i'))
  }
  for (const status of ['ringing', 'accepted', 'connecting', 'connected', 'declined', 'missed', 'ended', 'failed']) {
    assert.equal(sql.includes(`'${status}'`), true, `status ${status} missing from migration`)
  }
  assert.equal(/REFERENCES\s+matches/i.test(sql), false, 'friend calls must not reference the matches table')
  assert.equal(/\borbit_calls\b/.test(sql), false, 'friend calls must not reference orbit_calls')
})

test('server calls enforce friendship, blocks, DND and duplicate-call rules in the API layer', () => {
  const server = readFileSync(path.join(root, 'lib/social/facetime.ts'), 'utf8')
  for (const token of ['areFriends(', 'isBlockedBetween(', 'settings.dnd', 'already_in_call', 'pg_advisory_xact_lock', 'expireStaleFriendCalls']) {
    assert.equal(server.includes(token), true, `server call logic missing ${token}`)
  }
  // Every call/signal read must authorize the caller as a participant.
  assert.equal(server.includes('throw new FintechError(403, \'You are not part of this call.\''), true)
  assert.equal(server.includes('if (!canSignal(row.status))'), true)
})
