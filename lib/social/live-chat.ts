import 'server-only'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'

const ROOM_ID = /^[a-zA-Z0-9_-]{1,80}$/
const HISTORY = 60
const MIN_GAP_MS = 1000

export type LiveChatMessage = {
  id: number
  name: string
  body: string
  isBroadcaster: boolean
  createdAt: string
}

export function assertRoomId(roomId: string) {
  if (!ROOM_ID.test(roomId)) throw new FintechError(400, 'Invalid chat room.', 'invalid_room')
}

/** Returns messages newer than `afterId`, or the latest page when it is 0. */
export async function listLiveChat(roomId: string, afterId = 0): Promise<LiveChatMessage[]> {
  assertRoomId(roomId)
  const { rows } = await pool.query(
    `select * from (
       select id, name, body, is_broadcaster, created_at
       from live_stream_chat
       where room_id = $1 and id > $2
       order by id desc
       limit $3
     ) t order by id asc`,
    [roomId, Number.isSafeInteger(afterId) && afterId > 0 ? afterId : 0, HISTORY],
  )
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name as string,
    body: r.body as string,
    isBroadcaster: r.is_broadcaster as boolean,
    createdAt: (r.created_at as Date).toISOString(),
  }))
}

export async function postLiveChat(user: { id: string; name: string }, roomId: string, rawBody: unknown) {
  assertRoomId(roomId)
  const body = typeof rawBody === 'string' ? rawBody.replace(/\s+/g, ' ').trim() : ''
  if (!body || body.length > 500) throw new FintechError(400, 'Messages must be 1 to 500 characters.', 'invalid_message')

  const { rows: recent } = await pool.query(
    `select created_at from live_stream_chat where room_id = $1 and user_id = $2 order by id desc limit 1`,
    [roomId, user.id],
  )
  if (recent[0] && Date.now() - (recent[0].created_at as Date).getTime() < MIN_GAP_MS) {
    throw new FintechError(429, 'Slow down a little.', 'rate_limited')
  }

  // The broadcaster of an external stream, or the owner of a solo room, is shown with a badge.
  const { rows: owner } = await pool.query(
    `select 1 from live_streams where stream_key = $1 and broadcaster_id = $2
     union all select 1 where $1 = $2 limit 1`,
    [roomId, user.id],
  )
  await pool.query(
    `insert into live_stream_chat (room_id, user_id, name, body, is_broadcaster) values ($1, $2, $3, $4, $5)`,
    [roomId, user.id, user.name.slice(0, 40) || 'Viewer', body, owner.length > 0],
  )
}
