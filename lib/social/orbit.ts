import 'server-only'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { areFriends } from '@/lib/social/friends'
import { namesFor } from '@/lib/social/names'

export const ORBIT_ROOM_PREFIX = 'orbit-'
export const orbitRoomId = (threadId: string) => `${ORBIT_ROOM_PREFIX}${threadId}`
export const threadIdFromRoom = (roomId: string) => (roomId.startsWith(ORBIT_ROOM_PREFIX) ? roomId.slice(ORBIT_ROOM_PREFIX.length) : null)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_SQUAD = 12
const MAX_BODY = 1000
const MAX_CALL_PARTICIPANTS = 8
const ONLINE_SECONDS = 45
const LIVE_HOST_STALE_SECONDS = 20
const CALL_STALE_SECONDS = 25
const RING_TIMEOUT_SECONDS = 90
const SIGNAL_TTL_SECONDS = 60

export type OrbitMember = { userId: string; tag: string; avatar: string; online: boolean }
export type OrbitThread = {
  id: string
  kind: 'dm' | 'squad' | 'group'
  title: string
  members: OrbitMember[]
  liveActive: boolean
  liveHostId: string | null
  lastMessage: string
  lastAt: string | null
  unread: number
}
export type OrbitMessage = { id: number; userId: string | null; tag: string; kind: 'text' | 'system' | 'live' | 'invite' | 'call'; body: string; createdAt: string }

export type OrbitCallParticipant = {
  userId: string
  tag: string
  avatar: string
  state: 'ringing' | 'joined' | 'declined' | 'left'
  micOn: boolean
  cameraOn: boolean
}
export type OrbitCall = {
  id: string
  threadId: string
  threadTitle: string
  hostId: string
  hostTag: string
  status: 'ringing' | 'active' | 'ended'
  createdAt: string
  startedAt: string | null
  participants: OrbitCallParticipant[]
}

export type OrbitCallSignal = { id: number; from: string; type: 'offer' | 'answer' | 'ice'; payload: unknown }

export const isThreadId = (value: string) => UUID.test(value)

export async function assertMember(threadId: string, userId: string) {
  if (!isThreadId(threadId)) throw new FintechError(404, 'Thread not found.', 'not_found')
  const { rowCount } = await pool.query(`select 1 from orbit_members where thread_id = $1 and user_id = $2`, [threadId, userId])
  if (!rowCount) throw new FintechError(403, 'You are not part of this Orbit.', 'forbidden')
}

/** Who is online right now: recent Orbit activity or a fresh global heartbeat on the profile. */
async function onlineUserIds(userIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(userIds)].filter(Boolean)
  if (ids.length === 0) return new Set()
  const { rows } = await pool.query<{ id: string }>(
    `select distinct id from (
       select user_id as id from orbit_members
        where user_id = any($1::text[]) and last_seen_at > now() - make_interval(secs => $2)
       union
       select user_id as id from user_profiles
        where user_id = any($1::text[]) and last_seen_at > now() - make_interval(secs => $3)
     ) online`,
    [ids, ONLINE_SECONDS, 90],
  )
  return new Set(rows.map((r) => r.id))
}

/** Marks the caller as active in Orbit (and in their profile heartbeat row when one exists). */
export async function touchOrbitPresence(userId: string, threadId?: string) {
  await pool.query(
    `update orbit_members set last_seen_at = now() where user_id = $1 and ($2::uuid is null or thread_id = $2)`,
    [userId, threadId && isThreadId(threadId) ? threadId : null],
  )
  await pool.query(`update user_profiles set last_seen_at = now() where user_id = $1`, [userId]).catch(() => undefined)
}

export async function getOnlineStatus(userIds: string[]): Promise<string[]> {
  return [...(await onlineUserIds(userIds))]
}

/** Ends Orbit Live sessions whose host stopped heartbeating, so stale LIVE banners disappear on their own. */
async function expireStaleLive() {
  // The host counts as present while the Orbit page heartbeats (live_host_seen) or while they are sitting in
  // the Orbit Live room as a competitor (fresh stream_peers row for room `orbit-<threadId>`).
  await pool.query(
    `update orbit_threads t
        set live_active = false, live_host_id = null, live_host_seen = null
      where t.live_active = true
        and (t.live_host_seen is null or t.live_host_seen < now() - make_interval(secs => $1))
        and not exists (
          select 1 from stream_peers p
           where p."matchId" = 'orbit-' || t.id::text
             and p."userId" = t.live_host_id
             and p.role = 'competitor'
             and p."lastSeen" > now() - make_interval(secs => $2)
        )`,
    [LIVE_HOST_STALE_SECONDS, 30],
  )
}

export async function listThreads(userId: string): Promise<OrbitThread[]> {
  await expireStaleLive().catch(() => undefined)
  const { rows } = await pool.query<{
    id: string
    kind: 'dm' | 'squad' | 'group'
    name: string | null
    live_active: boolean
    live_host_id: string | null
    last_read_id: string
    members: string[]
    last_body: string | null
    last_at: Date | null
    unread: number
  }>(
    `select t.id, t.kind, t.name, t.live_active, t.live_host_id, m.last_read_id::text,
       (select array_agg(user_id) from orbit_members where thread_id = t.id) as members,
       (select body from orbit_messages where thread_id = t.id order by id desc limit 1) as last_body,
       (select created_at from orbit_messages where thread_id = t.id order by id desc limit 1) as last_at,
       (select count(*)::int from orbit_messages x where x.thread_id = t.id and x.id > m.last_read_id and x.user_id is distinct from $1 and x.kind = 'text') as unread
     from orbit_threads t join orbit_members m on m.thread_id = t.id and m.user_id = $1
     order by coalesce((select max(created_at) from orbit_messages where thread_id = t.id), t.created_at) desc limit 100`,
    [userId],
  )
  const allMemberIds = [...new Set(rows.flatMap((r) => r.members))]
  const [names, online] = await Promise.all([namesFor(allMemberIds), onlineUserIds(allMemberIds)])
  return rows.map((r) => {
    const members = r.members.map((id) => ({
      userId: id,
      tag: names.get(id)?.tag ?? 'player',
      avatar: names.get(id)?.avatar ?? '',
      online: online.has(id),
    }))
    const others = members.filter((m) => m.userId !== userId)
    return {
      id: r.id,
      kind: r.kind,
      title: r.kind !== 'dm' ? (r.name ?? (r.kind === 'group' ? 'Group chat' : 'Squad Orbit')) : (others[0]?.tag ?? 'Friend'),
      members,
      liveActive: r.live_active,
      liveHostId: r.live_host_id ?? null,
      lastMessage: r.last_body ?? '',
      lastAt: r.last_at ? r.last_at.toISOString() : null,
      unread: r.unread,
    }
  })
}

export async function openDm(userId: string, friendId: string): Promise<string> {
  if (!(await areFriends(userId, friendId))) throw new FintechError(403, 'Add this player as a friend before messaging.', 'not_friends')
  const existing = await pool.query<{ id: string }>(
    `select t.id from orbit_threads t
     where t.kind = 'dm'
       and exists (select 1 from orbit_members where thread_id = t.id and user_id = $1)
       and exists (select 1 from orbit_members where thread_id = t.id and user_id = $2) limit 1`,
    [userId, friendId],
  )
  if (existing.rows[0]) return existing.rows[0].id
  return createThread(userId, 'dm', null, [friendId])
}

export async function createSquad(userId: string, name: string, memberIds: string[], kind: 'squad' | 'group' = 'squad'): Promise<string> {
  const clean = name.trim().slice(0, 40)
  if (clean.length < 2) throw new FintechError(400, kind === 'group' ? 'Name your group chat.' : 'Name your Squad Orbit.', 'invalid_input')
  const ids = [...new Set(memberIds)].filter((id) => id !== userId)
  if (ids.length < 1 || ids.length + 1 > MAX_SQUAD) throw new FintechError(400, `Pick between 1 and ${MAX_SQUAD - 1} friends.`, 'invalid_input')
  for (const id of ids) {
    if (!(await areFriends(userId, id))) throw new FintechError(403, 'You can only add friends to a Squad Orbit.', 'not_friends')
  }
  return createThread(userId, kind, clean, ids)
}

async function createThread(userId: string, kind: OrbitThread['kind'], name: string | null, others: string[]) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const { rows } = await client.query<{ id: string }>(`insert into orbit_threads (kind, name, created_by) values ($1, $2, $3) returning id`, [kind, name, userId])
    const id = rows[0].id
    for (const member of [userId, ...others]) {
      await client.query(`insert into orbit_members (thread_id, user_id, last_seen_at) values ($1, $2, case when $2 = $3 then now() else null end)`, [id, member, userId])
    }
    await client.query('commit')
    return id
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/**
 * Group chats and squads: the creator deletes the whole chat for everyone, any other member leaves it.
 * Direct messages are not deletable here.
 */
export async function removeThread(threadId: string, userId: string): Promise<{ result: 'deleted' | 'left' }> {
  await assertMember(threadId, userId)
  const { rows } = await pool.query<{ kind: OrbitThread['kind']; created_by: string | null }>(
    `select kind, created_by from orbit_threads where id = $1`,
    [threadId],
  )
  const thread = rows[0]
  if (!thread) throw new FintechError(404, 'Thread not found.', 'not_found')
  if (thread.kind === 'dm') throw new FintechError(400, 'Direct messages cannot be deleted.', 'invalid_input')

  if (thread.created_by === userId) {
    await pool.query(`delete from orbit_threads where id = $1 and created_by = $2`, [threadId, userId])
    return { result: 'deleted' }
  }

  const client = await pool.connect()
  try {
    await client.query('begin')
    await client.query(`delete from orbit_members where thread_id = $1 and user_id = $2`, [threadId, userId])
    const left = await client.query<{ n: number }>(`select count(*)::int as n from orbit_members where thread_id = $1`, [threadId])
    if (left.rows[0].n < 2) await client.query(`delete from orbit_threads where id = $1`, [threadId])
    await client.query('commit')
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
  return { result: 'left' }
}

export async function getThreadMessages(threadId: string, userId: string, afterId = 0): Promise<{ messages: OrbitMessage[]; liveActive: boolean; liveHostId: string | null }> {
  await assertMember(threadId, userId)
  await expireStaleLive().catch(() => undefined)
  const { rows } = await pool.query<{ id: string; user_id: string | null; kind: OrbitMessage['kind']; body: string; created_at: Date }>(
    `select id::text, user_id, kind, body, created_at from orbit_messages where thread_id = $1 and id > $2 order by id asc limit 200`,
    [threadId, afterId],
  )
  const names = await namesFor([...new Set(rows.map((r) => r.user_id).filter((x): x is string => Boolean(x)))])
  const live = await pool.query<{ live_active: boolean; live_host_id: string | null }>(`select live_active, live_host_id from orbit_threads where id = $1`, [threadId])
  if (rows.length) {
    await pool.query(`update orbit_members set last_read_id = greatest(last_read_id, $3) where thread_id = $1 and user_id = $2`, [threadId, userId, rows[rows.length - 1].id])
  }
  return {
    liveActive: live.rows[0]?.live_active ?? false,
    liveHostId: live.rows[0]?.live_host_id ?? null,
    messages: rows.map((r) => ({
      id: Number(r.id),
      userId: r.user_id,
      tag: r.user_id ? (names.get(r.user_id)?.tag ?? 'player') : 'Orbit',
      kind: r.kind,
      body: r.body,
      createdAt: r.created_at.toISOString(),
    })),
  }
}

export async function postMessage(threadId: string, userId: string, body: string, kind: OrbitMessage['kind'] = 'text') {
  await assertMember(threadId, userId)
  const text = body.trim().slice(0, MAX_BODY)
  if (!text) throw new FintechError(400, 'Write a message first.', 'invalid_input')
  await pool.query(`insert into orbit_messages (thread_id, user_id, kind, body) values ($1, $2, $3, $4)`, [threadId, userId, kind, text])
}

/** Starts or ends the private Orbit Live session. Only the host (or a stale session) may end it. */
export async function setOrbitLive(threadId: string, userId: string, active: boolean) {
  await assertMember(threadId, userId)
  await expireStaleLive().catch(() => undefined)
  if (active) {
    // Stale sessions were cleared above, so a session that is still active belongs to its current host.
    const started = await pool.query(
      `update orbit_threads set live_active = true, live_host_id = $2, live_started_at = now(), live_host_seen = now()
        where id = $1 and (live_active = false or live_host_id = $2)`,
      [threadId, userId],
    )
    if (!started.rowCount) throw new FintechError(409, 'An Orbit Live session is already running in this thread.', 'live_in_progress')
    await postMessage(threadId, userId, 'started an Orbit Live session', 'live')
    return
  }
  const { rows } = await pool.query<{ live_host_id: string | null }>(`select live_host_id from orbit_threads where id = $1`, [threadId])
  const host = rows[0]?.live_host_id
  if (host && host !== userId) throw new FintechError(403, 'Only the session host can end this Orbit Live session.', 'forbidden')
  await pool.query(`update orbit_threads set live_active = false, live_host_id = null, live_host_seen = null where id = $1`, [threadId])
  // Clear the "Join" announcements so no stale LIVE banners remain in the chat list.
  await pool.query(`delete from orbit_messages where thread_id = $1 and kind = 'live'`, [threadId])
}

/** Keeps the host's Orbit Live session alive while they are on the Orbit page; the room page calls it too. */
export async function heartbeatOrbitLive(threadId: string, userId: string) {
  await assertMember(threadId, userId)
  await pool.query(`update orbit_threads set live_host_seen = now() where id = $1 and live_active = true and live_host_id = $2`, [threadId, userId])
}

/* ---------- Video calls (1-on-1 and group) ---------- */

type CallRow = {
  id: string
  thread_id: string
  host_id: string
  status: 'ringing' | 'active' | 'ended'
  created_at: Date
  started_at: Date | null
  ended_at: Date | null
}

/** Ends ringing/active calls whose host or joined members stopped checking in, and unanswered rings after 90s. */
async function expireStaleCalls() {
  // Joined participants that stopped polling are gone (closed tab, lost network).
  await pool.query(
    `update orbit_call_participants p set state = 'left'
      where p.state = 'joined'
        and p.call_id in (select id from orbit_calls where status in ('ringing', 'active'))
        and (p.last_seen_at is null or p.last_seen_at < now() - make_interval(secs => $1))`,
    [CALL_STALE_SECONDS],
  )
  const stale = await pool.query<{ id: string }>(
    `update orbit_calls c
        set status = 'ended', ended_at = now()
      where c.status in ('ringing', 'active')
        and (
          c.created_at < now() - make_interval(secs => $2)
          or not exists (
            select 1 from orbit_call_participants h
             where h.call_id = c.id and h.user_id = c.host_id and h.state = 'joined'
          )
        )
      returning c.id`,
    [CALL_STALE_SECONDS, RING_TIMEOUT_SECONDS],
  )
  if (stale.rowCount) {
    await pool.query(
      `update orbit_call_participants set state = 'left' where call_id = any($1::uuid[]) and state in ('ringing', 'joined')`,
      [stale.rows.map((r) => r.id)],
    )
  }
  await pool.query(`delete from orbit_call_signals where created_at < now() - make_interval(secs => $1)`, [SIGNAL_TTL_SECONDS])
}

async function hydrateCalls(rows: (CallRow & { thread_name: string | null; thread_kind: string; member_ids: string[] })[]): Promise<OrbitCall[]> {
  if (rows.length === 0) return []
  const callIds = rows.map((r) => r.id)
  const { rows: participantRows } = await pool.query<{
    call_id: string
    user_id: string
    state: OrbitCallParticipant['state']
    mic_on: boolean
    camera_on: boolean
  }>(`select call_id::text, user_id, state, mic_on, camera_on from orbit_call_participants where call_id = any($1::uuid[])`, [callIds])
  const userIds = [...new Set([...rows.flatMap((r) => r.member_ids), ...participantRows.map((p) => p.user_id)])]
  const names = await namesFor(userIds)
  return rows.map((row) => {
    const participants: OrbitCallParticipant[] = participantRows
      .filter((p) => p.call_id === row.id)
      .map((p) => ({
        userId: p.user_id,
        tag: names.get(p.user_id)?.tag ?? 'player',
        avatar: names.get(p.user_id)?.avatar ?? '',
        state: p.state,
        micOn: p.mic_on,
        cameraOn: p.camera_on,
      }))
    const others = participants.filter((p) => p.userId !== row.host_id)
    const title =
      row.thread_kind === 'dm'
        ? (names.get(others[0]?.userId ?? '')?.tag ?? 'Friend')
        : (row.thread_name ?? (row.thread_kind === 'group' ? 'Group chat' : 'Squad Orbit'))
    return {
      id: row.id,
      threadId: row.thread_id,
      threadTitle: title,
      hostId: row.host_id,
      hostTag: names.get(row.host_id)?.tag ?? 'player',
      status: row.status,
      createdAt: row.created_at.toISOString(),
      startedAt: row.started_at ? row.started_at.toISOString() : null,
      participants,
    }
  })
}

const CALL_SELECT = `
  select c.id::text, c.thread_id::text, c.host_id, c.status, c.created_at, c.started_at, c.ended_at,
         t.name as thread_name, t.kind as thread_kind,
         (select array_agg(user_id) from orbit_members where thread_id = t.id) as member_ids
    from orbit_calls c join orbit_threads t on t.id = c.thread_id`

/** The ringing/active call for one thread, touching the caller's participant heartbeat. */
export async function getThreadCall(threadId: string, userId: string): Promise<OrbitCall | null> {
  await assertMember(threadId, userId)
  await expireStaleCalls().catch(() => undefined)
  await pool.query(
    `update orbit_call_participants p set last_seen_at = now()
       from orbit_calls c
      where p.call_id = c.id and c.thread_id = $1 and c.status in ('ringing', 'active') and p.user_id = $2`,
    [threadId, userId],
  )
  const { rows } = await pool.query<CallRow & { thread_name: string | null; thread_kind: string; member_ids: string[] }>(
    `${CALL_SELECT} where c.thread_id = $1 and c.status in ('ringing', 'active') order by c.created_at desc limit 1`,
    [threadId],
  )
  return (await hydrateCalls(rows))[0] ?? null
}

/** Every ringing/active call in the caller's threads, so incoming calls ring on any Orbit screen. */
export async function listCallsForUser(userId: string): Promise<OrbitCall[]> {
  await expireStaleCalls().catch(() => undefined)
  await pool.query(
    `update orbit_call_participants p set last_seen_at = now()
       from orbit_calls c
      where p.call_id = c.id and c.status in ('ringing', 'active') and p.user_id = $1
        and exists (select 1 from orbit_members m where m.thread_id = c.thread_id and m.user_id = $1)`,
    [userId],
  )
  const { rows } = await pool.query<CallRow & { thread_name: string | null; thread_kind: string; member_ids: string[] }>(
    `${CALL_SELECT}
      where c.status in ('ringing', 'active')
        and exists (select 1 from orbit_members m where m.thread_id = c.thread_id and m.user_id = $1)
      order by c.created_at desc limit 10`,
    [userId],
  )
  return hydrateCalls(rows)
}

async function loadCall(callId: string): Promise<CallRow | null> {
  if (!UUID.test(callId)) return null
  const { rows } = await pool.query<CallRow>(
    `select id::text, thread_id::text, host_id, status, created_at, started_at, ended_at from orbit_calls where id = $1 limit 1`,
    [callId],
  )
  return rows[0] ?? null
}

/** Starts ringing everyone else in the thread. Returns the existing live call if one is already running. */
export async function startCall(threadId: string, userId: string): Promise<{ callId: string; threadId: string }> {
  await assertMember(threadId, userId)
  await expireStaleCalls().catch(() => undefined)
  const existing = await pool.query<{ id: string; mine: OrbitCallParticipant['state'] | null }>(
    `select c.id::text, p.state as mine
       from orbit_calls c
       left join orbit_call_participants p on p.call_id = c.id and p.user_id = $2
      where c.thread_id = $1 and c.status in ('ringing', 'active')
      order by c.created_at desc limit 1`,
    [threadId, userId],
  )
  if (existing.rows[0]) {
    // Reuse the running call for its host or anyone still ringing/joined; otherwise start a fresh call.
    if (existing.rows[0].mine === 'joined' || existing.rows[0].mine === 'ringing') {
      return { callId: existing.rows[0].id, threadId }
    }
    await endCall(existing.rows[0].id)
  }

  const { rows: members } = await pool.query<{ user_id: string }>(`select user_id from orbit_members where thread_id = $1 limit $2`, [threadId, MAX_CALL_PARTICIPANTS])
  const client = await pool.connect()
  let callId: string
  try {
    await client.query('begin')
    const created = await client.query<{ id: string }>(`insert into orbit_calls (thread_id, host_id, status) values ($1, $2, 'ringing') returning id::text`, [threadId, userId])
    callId = created.rows[0].id
    for (const member of members) {
      const self = member.user_id === userId
      await client.query(
        `insert into orbit_call_participants (call_id, user_id, state, joined_at, last_seen_at)
         values ($1, $2, $3, case when $3 = 'joined' then now() else null end, case when $3 = 'joined' then now() else null end)
         on conflict (call_id, user_id) do nothing`,
        [callId, member.user_id, self ? 'joined' : 'ringing'],
      )
    }
    await client.query(`insert into orbit_messages (thread_id, user_id, kind, body) values ($1, $2, 'call', 'started a video call')`, [threadId, userId])
    await client.query('commit')
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
  return { callId, threadId }
}

/**
 * Call lifecycle from a participant: `accept` joins the call, `decline` rejects the ring, `leave` exits a
 * joined call, and `end` (host) or the last joined participant leaving cancels the call for everyone.
 */
export async function actOnCall(
  callId: string,
  userId: string,
  action: 'accept' | 'decline' | 'leave' | 'end',
): Promise<{ status: OrbitCall['status'] }> {
  const call = await loadCall(callId)
  if (!call) throw new FintechError(404, 'This call has ended.', 'not_found')
  await assertMember(call.thread_id, userId)
  await expireStaleCalls().catch(() => undefined)
  const fresh = await loadCall(callId)
  if (!fresh || fresh.status === 'ended') {
    if (action === 'leave' || action === 'end') return { status: 'ended' }
    throw new FintechError(409, 'This call has ended.', 'call_ended')
  }
  const { rows: mine } = await pool.query<{ state: OrbitCallParticipant['state'] }>(
    `select state from orbit_call_participants where call_id = $1 and user_id = $2`,
    [callId, userId],
  )
  if (!mine[0]) throw new FintechError(403, 'You were not invited to this call.', 'forbidden')
  if (action === 'end' && userId !== fresh.host_id) {
    throw new FintechError(403, 'Only the host can end this call for everyone.', 'forbidden')
  }

  if (action === 'accept') {
    await pool.query(
      `update orbit_call_participants set state = 'joined', joined_at = coalesce(joined_at, now()), last_seen_at = now()
        where call_id = $1 and user_id = $2`,
      [callId, userId],
    )
    await pool.query(`update orbit_calls set status = 'active', started_at = coalesce(started_at, now()) where id = $1`, [callId])
    return { status: 'active' }
  }

  if (action === 'decline') {
    await pool.query(`update orbit_call_participants set state = 'declined', last_seen_at = now() where call_id = $1 and user_id = $2`, [callId, userId])
    const remaining = await pool.query<{ count: number }>(
      `select count(*)::int as count from orbit_call_participants where call_id = $1 and state in ('ringing', 'joined') and user_id <> $2`,
      [callId, fresh.host_id],
    )
    if (!remaining.rows[0]?.count) {
      await endCall(callId)
      return { status: 'ended' }
    }
    return { status: fresh.status }
  }

  // leave or end
  await pool.query(`update orbit_call_participants set state = 'left', last_seen_at = now() where call_id = $1 and user_id = $2`, [callId, userId])
  if (action === 'end' || userId === fresh.host_id) {
    await endCall(callId)
    return { status: 'ended' }
  }
  const others = await pool.query<{ count: number }>(
    `select count(*)::int as count from orbit_call_participants where call_id = $1 and user_id <> $2 and state = 'joined'`,
    [callId, userId],
  )
  if (!others.rows[0]?.count) {
    await endCall(callId)
    return { status: 'ended' }
  }
  return { status: fresh.status }
}

async function endCall(callId: string) {
  await pool.query(`update orbit_calls set status = 'ended', ended_at = now() where id = $1 and status <> 'ended'`, [callId])
  await pool.query(`update orbit_call_participants set state = 'left' where call_id = $1 and state in ('ringing', 'joined')`, [callId])
  await pool.query(`delete from orbit_call_signals where call_id = $1`, [callId])
}

export async function updateCallMedia(callId: string, userId: string, media: { micOn?: boolean; cameraOn?: boolean }) {
  if (typeof media.micOn !== 'boolean' && typeof media.cameraOn !== 'boolean') return
  await pool.query(
    `update orbit_call_participants
        set mic_on = coalesce($3, mic_on), camera_on = coalesce($4, camera_on), last_seen_at = now()
      where call_id = $1 and user_id = $2`,
    [callId, userId, typeof media.micOn === 'boolean' ? media.micOn : null, typeof media.cameraOn === 'boolean' ? media.cameraOn : null],
  )
}

const MAX_OFFER_BYTES = 32_000
const MAX_ICE_BYTES = 2_000

export async function postCallSignal(
  threadId: string,
  from: string,
  input: { callId: string; to: string; type: 'offer' | 'answer' | 'ice'; payload: unknown },
) {
  await assertMember(threadId, from)
  const call = await loadCall(input.callId)
  if (!call || call.thread_id !== threadId || call.status === 'ended') throw new FintechError(409, 'This call has ended.', 'call_ended')
  const { rows: members } = await pool.query<{ user_id: string; state: OrbitCallParticipant['state'] }>(
    `select user_id, state from orbit_call_participants where call_id = $1 and user_id = any($2::text[])`,
    [input.callId, [from, input.to]],
  )
  const sender = members.find((m) => m.user_id === from)
  const recipient = members.find((m) => m.user_id === input.to)
  if (!sender || sender.state !== 'joined') throw new FintechError(403, 'Join the call before signaling.', 'forbidden')
  if (!recipient || (recipient.state !== 'joined' && recipient.state !== 'ringing')) throw new FintechError(404, 'That player is not in this call.', 'not_found')
  if (input.to === from) throw new FintechError(400, 'Invalid recipient.', 'invalid_input')

  const payload = input.payload as Record<string, unknown> | null
  if (!payload || typeof payload !== 'object') throw new FintechError(400, 'Invalid signal payload.', 'invalid_input')
  if (input.type === 'offer' || input.type === 'answer') {
    if (payload.type !== input.type || typeof payload.sdp !== 'string') throw new FintechError(400, 'Invalid signal payload.', 'invalid_input')
    if (JSON.stringify(payload).length > MAX_OFFER_BYTES) throw new FintechError(413, 'Signal too large.', 'invalid_input')
  } else if (input.type === 'ice') {
    if (typeof payload.candidate !== 'string') throw new FintechError(400, 'Invalid signal payload.', 'invalid_input')
    if (JSON.stringify(payload).length > MAX_ICE_BYTES) throw new FintechError(413, 'Signal too large.', 'invalid_input')
  } else {
    throw new FintechError(400, 'Invalid signal type.', 'invalid_input')
  }

  const { rows } = await pool.query<{ id: string }>(
    `insert into orbit_call_signals (call_id, from_user, to_user, type, payload) values ($1, $2, $3, $4, $5::jsonb) returning id::text`,
    [input.callId, from, input.to, input.type, JSON.stringify(payload)],
  )
  return { id: Number(rows[0].id) }
}

/** Returns and consumes signals addressed to the caller, so offers/answers/candidates are delivered once. */
export async function collectCallSignals(callId: string, userId: string, afterId: number): Promise<OrbitCallSignal[]> {
  if (!UUID.test(callId)) return []
  const { rows } = await pool.query<{ id: string; from_user: string; type: OrbitCallSignal['type']; payload: unknown }>(
    `select id::text, from_user, type, payload from orbit_call_signals
      where call_id = $1 and to_user = $2 and id > $3
      order by id asc limit 100`,
    [callId, userId, Number.isFinite(afterId) && afterId > 0 ? afterId : 0],
  )
  if (rows.length) {
    await pool.query(`delete from orbit_call_signals where id = any($1::bigint[])`, [rows.map((r) => r.id)])
  }
  return rows.map((r) => ({ id: Number(r.id), from: r.from_user, type: r.type, payload: r.payload }))
}
