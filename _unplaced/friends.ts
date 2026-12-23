import 'server-only'
import { pool } from '@/lib/db'
import { FintechError } from '@/lib/fintech/errors'
import { getLiveMap } from '@/lib/social/live'
import { namesFor } from '@/lib/social/names'

export type FriendCard = { userId: string; tag: string; avatar: string; live: boolean; viewers: number; liveHref: string | null }
export type FriendState = 'none' | 'friends' | 'outgoing' | 'incoming'
export type FriendLists = { friends: FriendCard[]; incoming: FriendCard[]; outgoing: FriendCard[] }

async function cards(userIds: string[]): Promise<Map<string, FriendCard>> {
  const [names, live] = await Promise.all([namesFor(userIds), getLiveMap()])
  return new Map(
    userIds.map((id) => {
      const n = names.get(id)
      const l = live.get(id)
      return [
        id,
        { userId: id, tag: n?.tag ?? 'player', avatar: n?.avatar ?? '', live: Boolean(l), viewers: l?.viewers ?? 0, liveHref: l?.href ?? null },
      ] as const
    }),
  )
}

export async function listFriends(userId: string): Promise<FriendLists> {
  const { rows } = await pool.query<{ requester_id: string; addressee_id: string; status: string }>(
    `select requester_id, addressee_id, status from friendships where requester_id = $1 or addressee_id = $1 order by created_at desc limit 300`,
    [userId],
  )
  const other = (r: (typeof rows)[number]) => (r.requester_id === userId ? r.addressee_id : r.requester_id)
  const map = await cards([...new Set(rows.map(other))])
  const pick = (list: typeof rows) => list.map((r) => map.get(other(r))).filter((c): c is FriendCard => Boolean(c))
  const friends = pick(rows.filter((r) => r.status === 'accepted')).sort((a, b) => Number(b.live) - Number(a.live) || a.tag.localeCompare(b.tag))
  return {
    friends,
    incoming: pick(rows.filter((r) => r.status === 'pending' && r.addressee_id === userId)),
    outgoing: pick(rows.filter((r) => r.status === 'pending' && r.requester_id === userId)),
  }
}

export async function friendState(userId: string, otherId: string): Promise<FriendState> {
  if (userId === otherId) return 'none'
  const { rows } = await pool.query<{ requester_id: string; status: string }>(
    `select requester_id, status from friendships
     where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1) limit 1`,
    [userId, otherId],
  )
  const row = rows[0]
  if (!row) return 'none'
  if (row.status === 'accepted') return 'friends'
  return row.requester_id === userId ? 'outgoing' : 'incoming'
}

export async function areFriends(a: string, b: string) {
  return (await friendState(a, b)) === 'friends'
}

export async function sendFriendRequest(userId: string, targetId: string): Promise<FriendState> {
  if (userId === targetId) throw new FintechError(400, 'You cannot add yourself.', 'invalid_input')
  const state = await friendState(userId, targetId)
  if (state === 'friends' || state === 'outgoing') return state
  if (state === 'incoming') return acceptFriend(userId, targetId)
  await pool.query(`insert into friendships (requester_id, addressee_id) values ($1, $2) on conflict do nothing`, [userId, targetId])
  return 'outgoing'
}

export async function acceptFriend(userId: string, requesterId: string): Promise<FriendState> {
  const res = await pool.query(
    `update friendships set status = 'accepted', responded_at = now()
     where requester_id = $2 and addressee_id = $1 and status = 'pending'`,
    [userId, requesterId],
  )
  if (!res.rowCount) throw new FintechError(404, 'That friend request is no longer pending.', 'not_found')
  return 'friends'
}

/** Declines an incoming request, cancels an outgoing one, or removes a friend. */
export async function removeFriendship(userId: string, otherId: string): Promise<FriendState> {
  await pool.query(
    `delete from friendships where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)`,
    [userId, otherId],
  )
  return 'none'
}
