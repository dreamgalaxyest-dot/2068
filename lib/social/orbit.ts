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

export type OrbitMember = { userId: string; tag: string; avatar: string }
export type OrbitThread = {
  id: string
  kind: 'dm' | 'squad' | 'group'
  title: string
  members: OrbitMember[]
  liveActive: boolean
  lastMessage: string
  lastAt: string | null
  unread: number
}
export type OrbitMessage = { id: number; userId: string | null; tag: string; kind: 'text' | 'system' | 'live' | 'invite'; body: string; createdAt: string }

export const isThreadId = (value: string) => UUID.test(value)

export async function assertMember(threadId: string, userId: string) {
  if (!isThreadId(threadId)) throw new FintechError(404, 'Thread not found.', 'not_found')
  const { rowCount } = await pool.query(`select 1 from orbit_members where thread_id = $1 and user_id = $2`, [threadId, userId])
  if (!rowCount) throw new FintechError(403, 'You are not part of this Orbit.', 'forbidden')
}

export async function listThreads(userId: string): Promise<OrbitThread[]> {
  const { rows } = await pool.query<{
    id: string
    kind: 'dm' | 'squad' | 'group'
    name: string | null
    live_active: boolean
    last_read_id: string
    members: string[]
    last_body: string | null
    last_at: Date | null
    unread: number
  }>(
    `select t.id, t.kind, t.name, t.live_active, m.last_read_id::text,
       (select array_agg(user_id) from orbit_members where thread_id = t.id) as members,
       (select body from orbit_messages where thread_id = t.id order by id desc limit 1) as last_body,
       (select created_at from orbit_messages where thread_id = t.id order by id desc limit 1) as last_at,
       (select count(*)::int from orbit_messages x where x.thread_id = t.id and x.id > m.last_read_id and x.user_id is distinct from $1) as unread
     from orbit_threads t join orbit_members m on m.thread_id = t.id and m.user_id = $1
     order by coalesce((select max(created_at) from orbit_messages where thread_id = t.id), t.created_at) desc limit 100`,
    [userId],
  )
  const names = await namesFor([...new Set(rows.flatMap((r) => r.members))])
  return rows.map((r) => {
    const members = r.members.map((id) => ({ userId: id, tag: names.get(id)?.tag ?? 'player', avatar: names.get(id)?.avatar ?? '' }))
    const others = members.filter((m) => m.userId !== userId)
    return {
      id: r.id,
      kind: r.kind,
      title: r.kind !== 'dm' ? (r.name ?? (r.kind === 'group' ? 'Group chat' : 'Squad Orbit')) : (others[0]?.tag ?? 'Friend'),
      members,
      liveActive: r.live_active,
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
  if (clean.length < 2) throw new FintechError(400, 'Name your Squad Orbit.', 'invalid_input')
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
      await client.query(`insert into orbit_members (thread_id, user_id) values ($1, $2)`, [id, member])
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

export async function getThreadMessages(threadId: string, userId: string, afterId = 0): Promise<{ messages: OrbitMessage[]; liveActive: boolean }> {
  await assertMember(threadId, userId)
  const { rows } = await pool.query<{ id: string; user_id: string | null; kind: OrbitMessage['kind']; body: string; created_at: Date }>(
    `select id::text, user_id, kind, body, created_at from orbit_messages where thread_id = $1 and id > $2 order by id asc limit 200`,
    [threadId, afterId],
  )
  const names = await namesFor([...new Set(rows.map((r) => r.user_id).filter((x): x is string => Boolean(x)))])
  const live = await pool.query<{ live_active: boolean }>(`select live_active from orbit_threads where id = $1`, [threadId])
  if (rows.length) {
    await pool.query(`update orbit_members set last_read_id = greatest(last_read_id, $3) where thread_id = $1 and user_id = $2`, [threadId, userId, rows[rows.length - 1].id])
  }
  return {
    liveActive: live.rows[0]?.live_active ?? false,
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

/** Starts or ends the private Orbit live session. Only thread members can ever see or join the room. */
export async function setOrbitLive(threadId: string, userId: string, active: boolean) {
  await assertMember(threadId, userId)
  await pool.query(
    `update orbit_threads set live_active = $2, live_started_at = case when $2 then now() else live_started_at end where id = $1`,
    [threadId, active],
  )
  if (active) await postMessage(threadId, userId, 'started an Orbit Live session', 'live')
}
