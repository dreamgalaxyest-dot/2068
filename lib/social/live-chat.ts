import 'server-only'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { getDailyOracleUserId } from '@/lib/predictions/engine'

const ROOM_ID = /^[a-zA-Z0-9_-]{1,80}$/
const HISTORY = 60
const MIN_GAP_MS = 1000

/** Quick like reactions a spectator can send on a live stream or match room. */
export const LIVE_REACTIONS = ['🌌', '🚀', '🔥', '💜', '🏆', '👏'] as const
export type LiveReactionEmoji = (typeof LIVE_REACTIONS)[number]

const REACTION_GAP_MS = 500
/** Reactions stay in the floating overlay for this many seconds. */
const REACTION_FLOAT_SECONDS = 8
/** Like counts cover the last 12 hours of the room. */
const REACTION_COUNT_HOURS = 12

export type LiveChatMessage = {
  id: number
  name: string
  body: string
  isBroadcaster: boolean
  /** Today's #1 predictor on the daily SR leaderboard. */
  isOracle: boolean
  createdAt: string
}

let oracleCache: { id: string | null; at: number } = { id: null, at: 0 }
async function currentOracleId(): Promise<string | null> {
  if (Date.now() - oracleCache.at < 30_000) return oracleCache.id
  const id = await getDailyOracleUserId().catch(() => null)
  oracleCache = { id, at: Date.now() }
  return id
}

export function assertRoomId(roomId: string) {
  if (!ROOM_ID.test(roomId)) throw new FintechError(400, 'Invalid chat room.', 'invalid_room')
}

/** Returns messages newer than `afterId`, or the latest page when it is 0. */
export async function listLiveChat(roomId: string, afterId = 0): Promise<LiveChatMessage[]> {
  assertRoomId(roomId)
  const [{ rows }, oracleId] = await Promise.all([
    pool.query(
      `select * from (
         select id, user_id, name, body, is_broadcaster, created_at
         from live_stream_chat
         where room_id = $1 and id > $2
         order by id desc
         limit $3
       ) t order by id asc`,
      [roomId, Number.isSafeInteger(afterId) && afterId > 0 ? afterId : 0, HISTORY],
    ),
    currentOracleId(),
  ])
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name as string,
    body: r.body as string,
    isBroadcaster: r.is_broadcaster as boolean,
    isOracle: Boolean(oracleId && r.user_id === oracleId),
    createdAt: (r.created_at as Date).toISOString(),
  }))
}

export type LiveReaction = { id: number; name: string; emoji: string; createdAt: string; mine: boolean }
export type LiveReactions = { reactions: LiveReaction[]; counts: Record<string, number>; total: number }

/** Recent reactions for the floating overlay, plus like counts per emoji for the room. */
export async function listLiveReactions(roomId: string, viewerUserId: string | null = null): Promise<LiveReactions> {
  assertRoomId(roomId)
  const [recent, counts] = await Promise.all([
    pool.query(
      `select id, user_id, name, emoji, created_at from live_stream_reactions
        where room_id = $1 and created_at > now() - make_interval(secs => $2)
        order by id desc limit 30`,
      [roomId, REACTION_FLOAT_SECONDS],
    ),
    pool.query<{ emoji: string; count: string }>(
      `select emoji, count(*)::text as count from live_stream_reactions
        where room_id = $1 and created_at > now() - make_interval(hours => $2)
        group by emoji`,
      [roomId, REACTION_COUNT_HOURS],
    ),
  ])
  const tally: Record<string, number> = {}
  let total = 0
  for (const row of counts.rows) {
    const n = Number(row.count) || 0
    tally[row.emoji] = n
    total += n
  }
  return {
    reactions: recent.rows
      .map((r) => ({
        id: Number(r.id),
        name: r.name as string,
        emoji: r.emoji as string,
        createdAt: (r.created_at as Date).toISOString(),
        mine: Boolean(viewerUserId && r.user_id === viewerUserId),
      }))
      .reverse(),
    counts: tally,
    total,
  }
}

/** Records one like reaction. Signed-in viewers use their tag; guests are rate-limited by sender key. */
export async function postLiveReaction(
  user: { id: string; name: string } | null,
  senderKey: string,
  roomId: string,
  rawEmoji: unknown,
): Promise<{ emoji: string }> {
  assertRoomId(roomId)
  const emoji = typeof rawEmoji === 'string' ? rawEmoji.trim() : ''
  if (!(LIVE_REACTIONS as readonly string[]).includes(emoji)) {
    throw new FintechError(400, 'Pick one of the DG reactions.', 'invalid_reaction')
  }
  const key = senderKey.slice(0, 80)
  if (!key) throw new FintechError(400, 'Could not identify the sender.', 'invalid_sender')

  const { rows: recent } = await pool.query(
    `select created_at from live_stream_reactions where room_id = $1 and sender_key = $2 order by id desc limit 1`,
    [roomId, key],
  )
  if (recent[0] && Date.now() - (recent[0].created_at as Date).getTime() < REACTION_GAP_MS) {
    throw new FintechError(429, 'Easy there — one reaction at a time.', 'rate_limited')
  }

  const name = (user?.name ?? 'Guest').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Guest'
  await pool.query(
    `insert into live_stream_reactions (room_id, user_id, name, emoji, sender_key) values ($1, $2, $3, $4, $5)`,
    [roomId, user?.id ?? null, name, emoji, key],
  )
  // Old reactions are only kept for the like counts above; clear anything older than two days now and then.
  await pool
    .query(`delete from live_stream_reactions where room_id = $1 and created_at < now() - interval '2 days'`, [roomId])
    .catch(() => undefined)
  return { emoji }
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
