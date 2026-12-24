import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  arenaMatches,
  matchmakingQueue,
  squadMembers,
  type ArenaGenre,
  type ArenaMode,
  type ArenaPlatform,
} from '@/lib/db/schema'
import { insertMatch, loadActiveSquad, oneOf, type MatchSpec } from '@/lib/arena/matches'
import type { Db, Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { centsFromDb } from '@/lib/fintech/money'
import { ARENA_GENRES, ARENA_MODES, ARENA_PLATFORMS } from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'
import { assertFloor, lockWallet } from '@/lib/fintech/wallet'
import { lockMatchTicket } from '@/lib/social/wagers'

type QueueRow = typeof matchmakingQueue.$inferSelect

const BASE_WINDOW = 100
const MAX_WINDOW = 600
const WINDOW_GROWTH_PER_SECOND = 5

/**
 * Acceptable rating gap. It starts at 100 points plus half the player's rating deviation (uncertain players
 * are matched more loosely) and widens by 5 points per second waited, up to 600.
 */
export function ratingWindow(entry: Pick<QueueRow, 'skillRd' | 'joinedAt'>, now = new Date()): number {
  const waitedSeconds = Math.max(0, (now.getTime() - entry.joinedAt.getTime()) / 1000)
  return Math.min(MAX_WINDOW, BASE_WINDOW + Number(entry.skillRd) * 0.5 + waitedSeconds * WINDOW_GROWTH_PER_SECOND)
}

export function platformsCompatible(a: Pick<QueueRow, 'platform' | 'crossplay'>, b: Pick<QueueRow, 'platform' | 'crossplay'>): boolean {
  return a.platform === b.platform || (a.crossplay && b.crossplay)
}

/** Both players' windows must contain the gap, so neither is matched outside what they would accept. */
export function isCompatible(a: QueueRow, b: QueueRow, now = new Date()): boolean {
  if (a.mode !== b.mode || a.genre !== b.genre || !platformsCompatible(a, b)) return false
  return Math.abs(a.skillRating - b.skillRating) <= Math.min(ratingWindow(a, now), ratingWindow(b, now))
}

async function lockBucket(tx: Tx, mode: ArenaMode, genre: ArenaGenre) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`arena-queue:${mode}:${genre}`}))`)
}

async function rosterFor(tx: Tx, entry: QueueRow, side: 'A' | 'B'): Promise<MatchSpec['participants']> {
  if (entry.mode !== 'team' || !entry.squadId) return [{ userId: entry.userId, side, isCaptain: true }]
  const members = await tx.select().from(squadMembers).where(eq(squadMembers.squadId, entry.squadId))
  return members.map((m) => ({ userId: m.userId, side, isCaptain: m.userId === entry.userId, squadId: entry.squadId }))
}

async function markMatched(tx: Tx, userIds: string[], matchId: string) {
  for (const userId of userIds) {
    await tx.update(matchmakingQueue).set({ status: 'matched', matchId }).where(eq(matchmakingQueue.userId, userId))
  }
}

/** Pairs `me` with the closest compatible waiting entry, or starts a solo run. Caller holds the bucket lock. */
async function tryMatch(tx: Tx, me: QueueRow) {
  if (me.mode === 'solo') {
    const match = await insertMatch(tx, {
      hostId: me.userId,
      mode: 'solo',
      genre: me.genre,
      platform: me.platform,
      crossplay: false,
      gameTitle: '',
      competitionKind: 'standard',
      splitKind: 'flagship_70_30',
      participants: [{ userId: me.userId, side: 'A', isCaptain: true }],
    })
    await markMatched(tx, [me.userId], match.id)
    return match
  }

  const waiting = await tx
    .select()
    .from(matchmakingQueue)
    .where(
      and(
        eq(matchmakingQueue.mode, me.mode),
        eq(matchmakingQueue.genre, me.genre),
        eq(matchmakingQueue.status, 'searching'),
        ne(matchmakingQueue.userId, me.userId),
      ),
    )
    .orderBy(asc(matchmakingQueue.joinedAt))
  const now = new Date()
  const candidate = waiting
    .filter((entry) => isCompatible(me, entry, now))
    .sort((a, b) => Math.abs(a.skillRating - me.skillRating) - Math.abs(b.skillRating - me.skillRating))[0]
  if (!candidate) return null

  const sharedPlatform = candidate.platform === me.platform
  const match = await insertMatch(tx, {
    hostId: candidate.userId,
    mode: me.mode,
    genre: me.genre,
    platform: candidate.platform,
    crossplay: !sharedPlatform,
    gameTitle: '',
    competitionKind: 'standard',
    splitKind: 'flagship_70_30',
    participants: [...(await rosterFor(tx, candidate, 'A')), ...(await rosterFor(tx, me, 'B'))],
  })
  await markMatched(tx, [candidate.userId, me.userId], match.id)
  await lockMatchTicket(tx, {
    matchId: match.id,
    player1Id: candidate.userId,
    player2Id: me.userId,
    gameTitle: match.gameTitle,
    platform: match.platform,
  })
  return match
}

export type QueueInput = { mode: unknown; genre: unknown; platform: unknown; crossplay?: unknown; squadId?: unknown }

export async function joinQueue(user: ArenaUser, input: QueueInput, database: Db = db) {
  const mode = oneOf(input.mode, ARENA_MODES, 'mode')
  const genre = oneOf(input.genre, ARENA_GENRES, 'genre')
  const requestedPlatform = oneOf(input.platform, ARENA_PLATFORMS, 'platform')
  const { profile } = await ensureProfile(user, database)

  return database.transaction(async (tx) => {
    await lockBucket(tx, mode, genre)
    const wallet = await lockWallet(tx, user.id)
    assertFloor(centsFromDb(wallet.availableBalance))

    const [current] = await tx.select().from(matchmakingQueue).where(eq(matchmakingQueue.userId, user.id)).limit(1)
    if (current?.status === 'searching') return { status: 'searching' as const, matchId: null }
    if (current?.status === 'matched' && current.matchId) {
      const [existing] = await tx.select({ status: arenaMatches.status }).from(arenaMatches).where(eq(arenaMatches.id, current.matchId)).limit(1)
      if (existing && (existing.status === 'open' || existing.status === 'live')) {
        return { status: 'matched' as const, matchId: current.matchId }
      }
    }
    if (current) await tx.delete(matchmakingQueue).where(eq(matchmakingQueue.userId, user.id))

    let platform: ArenaPlatform = requestedPlatform
    let crossplay = input.crossplay === true
    let squadId: string | null = null
    if (mode === 'team') {
      if (typeof input.squadId !== 'string') throw new FintechError(400, 'Choose a squad to queue as a team.', 'invalid_input')
      const { members } = await loadActiveSquad(tx, input.squadId, user.id)
      squadId = input.squadId
      platform = members.find((m) => m.userId === user.id)?.platform ?? requestedPlatform
      crossplay = crossplay || new Set(members.map((m) => m.platform)).size > 1
    }

    const [entry] = await tx
      .insert(matchmakingQueue)
      .values({ userId: user.id, mode, genre, platform, crossplay, squadId, skillRating: profile.skillRating, skillRd: profile.skillRd })
      .returning()
    const match = await tryMatch(tx, entry)
    return match ? { status: 'matched' as const, matchId: match.id } : { status: 'searching' as const, matchId: null }
  })
}

/** Poll endpoint: reports the result and retries pairing, since windows widen as a player waits. */
export async function queueStatus(userId: string, database: Db = db) {
  return database.transaction(async (tx) => {
    const [entry] = await tx.select().from(matchmakingQueue).where(eq(matchmakingQueue.userId, userId)).limit(1)
    if (!entry) return { status: 'idle' as const, matchId: null }
    if (entry.status === 'matched') return { status: 'matched' as const, matchId: entry.matchId }
    await lockBucket(tx, entry.mode, entry.genre)
    const [fresh] = await tx.select().from(matchmakingQueue).where(eq(matchmakingQueue.userId, userId)).limit(1)
    if (!fresh) return { status: 'idle' as const, matchId: null }
    if (fresh.status === 'matched') return { status: 'matched' as const, matchId: fresh.matchId }
    const match = await tryMatch(tx, fresh)
    return match
      ? { status: 'matched' as const, matchId: match.id }
      : { status: 'searching' as const, matchId: null, windowPoints: Math.round(ratingWindow(fresh)) }
  })
}

export async function leaveQueue(userId: string, database: Db = db) {
  const removed = await database
    .delete(matchmakingQueue)
    .where(and(eq(matchmakingQueue.userId, userId), eq(matchmakingQueue.status, 'searching')))
    .returning({ userId: matchmakingQueue.userId })
  return { left: removed.length > 0 }
}
