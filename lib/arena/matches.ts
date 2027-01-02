import { and, asc, eq, inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  arenaMatches,
  arenaMatchParticipants,
  squadMembers,
  squads,
  type ArenaCompetitionKind,
  type ArenaGenre,
  type ArenaMode,
  type ArenaPlatform,
  type ArenaSplitKind,
} from '@/lib/db/schema'
import { assertMatchId, isUuid } from '@/lib/arena/ids'
import { newStreamKey, playbackUrls } from '@/lib/arena/stream-urls'
import type { Db, Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { centsFromDb } from '@/lib/fintech/money'
import {
  ARENA_GENRES,
  ARENA_MODES,
  ARENA_PLATFORMS,
  COMPETITION_KINDS,
  MAX_BACKERS_PER_MATCH,
} from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'
import { assertFloor, lockWallet } from '@/lib/fintech/wallet'
import { lockMatchTicket, parseWagerCb, recordWagerOffer } from '@/lib/social/wagers'
import { checkWagerAgainstBacking, parseBackingLimits, parsePlayersRequired } from '@/lib/match-limits'

export type MatchSpec = {
  hostId: string
  mode: ArenaMode
  genre: ArenaGenre
  platform: ArenaPlatform
  crossplay: boolean
  gameTitle: string
  competitionKind: ArenaCompetitionKind
  splitKind: ArenaSplitKind
  participants: { userId: string; side: 'A' | 'B'; isCaptain: boolean; squadId?: string | null }[]
  playersRequired?: number
  minBackingCents?: number
  maxBackingCents?: number
}

/** Inserts a match with its participants and a fresh unique stream key. Runs inside the caller's transaction. */
export async function insertMatch(tx: Tx, spec: MatchSpec) {
  const streamKey = newStreamKey()
  const urls = playbackUrls(streamKey)
  const [match] = await tx
    .insert(arenaMatches)
    .values({
      hostId: spec.hostId,
      mode: spec.mode,
      genre: spec.genre,
      platform: spec.platform,
      crossplay: spec.crossplay,
      gameTitle: spec.gameTitle,
      competitionKind: spec.competitionKind,
      splitKind: spec.splitKind,
      streamKey,
      flvPlaybackUrl: urls.flv,
      hlsPlaybackUrl: urls.hls,
      maxBackers: MAX_BACKERS_PER_MATCH,
      playersRequired: spec.playersRequired ?? 2,
      minBackingCents: spec.minBackingCents ?? 0,
      maxBackingCents: spec.maxBackingCents ?? 1_000_000,
    })
    .returning()
  await tx.insert(arenaMatchParticipants).values(
    spec.participants.map((p) => ({
      matchId: match.id,
      userId: p.userId,
      side: p.side,
      isCaptain: p.isCaptain,
      squadId: p.squadId ?? null,
    })),
  )
  return match
}

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], label: string): T => {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    throw new FintechError(400, `Invalid ${label}.`, 'invalid_input')
  }
  return value as T
}

export type CreateMatchInput = {
  mode: unknown
  genre: unknown
  platform: unknown
  gameTitle?: unknown
  crossplay?: unknown
  squadId?: unknown
  competitionKind?: unknown
  wagerCloutbucks?: unknown
  /** Preset id (1v1, 2v2, 3v3, 5v5) or custom. */
  playersRequired?: unknown
  customPlayers?: unknown
  minBackingDollars?: unknown
  maxBackingDollars?: unknown
}

/** Squad roster for a team entry. The squad must be active, led by `userId`, and unanimously approved. */
export async function loadActiveSquad(tx: Tx, squadId: string, leaderId: string) {
  const [squad] = await tx.select().from(squads).where(eq(squads.id, squadId)).limit(1)
  if (!squad || squad.leaderId !== leaderId) throw new FintechError(403, 'Only the squad leader can enter a team match.', 'not_squad_leader')
  if (squad.status !== 'active') throw new FintechError(409, 'Every squad member must approve before the squad can play.', 'squad_not_active')
  const members = await tx.select().from(squadMembers).where(eq(squadMembers.squadId, squadId))
  if (members.some((m) => !m.unanimousApproved)) {
    throw new FintechError(409, 'Every squad member must approve before the squad can play.', 'squad_not_active')
  }
  return { squad, members }
}

export async function createMatch(user: ArenaUser, input: CreateMatchInput, opts: { admin?: boolean } = {}, database: Db = db) {
  const mode = oneOf(input.mode, ARENA_MODES, 'mode')
  const genre = oneOf(input.genre, ARENA_GENRES, 'genre')
  const platform = oneOf(input.platform, ARENA_PLATFORMS, 'platform')
  // Multiplier events are scheduled by staff; players always create standard matches.
  const competitionKind = opts.admin ? oneOf(input.competitionKind ?? 'standard', COMPETITION_KINDS, 'competition kind') : 'standard'
  const gameTitle = typeof input.gameTitle === 'string' ? input.gameTitle.trim().slice(0, 80) : ''
  const crossplay = input.crossplay === true
  const wager = parseWagerCb(input.wagerCloutbucks)
  const players = parsePlayersRequired(input.playersRequired, input.customPlayers)
  if ('error' in players) throw new FintechError(400, players.error, 'invalid_players_required')
  const backing = parseBackingLimits(input.minBackingDollars, input.maxBackingDollars)
  if ('error' in backing) throw new FintechError(400, backing.error, 'invalid_backing_limits')
  // The host's Min/Max backing limits also cap CloutBucks wagers on this match.
  const wagerCheck = checkWagerAgainstBacking(wager, backing.minCents, backing.maxCents)
  if ('error' in wagerCheck) throw new FintechError(400, wagerCheck.error, 'invalid_wager')

  const { profile } = await ensureProfile(user, database)
  return database.transaction(async (tx) => {
    const wallet = await lockWallet(tx, user.id)
    assertFloor(centsFromDb(wallet.availableBalance))

    let participants: MatchSpec['participants'] = [{ userId: user.id, side: 'A', isCaptain: true }]
    if (mode === 'team') {
      if (typeof input.squadId !== 'string') throw new FintechError(400, 'Choose a squad for a team match.', 'invalid_input')
      const { squad, members } = await loadActiveSquad(tx, input.squadId, user.id)
      participants = members.map((m) => ({ userId: m.userId, side: 'A' as const, isCaptain: m.userId === squad.leaderId, squadId: squad.id }))
    }

    const splitKind: ArenaSplitKind =
      profile.isVerifiedCreator && profile.kycStatus === 'verified' ? 'creator_90_10' : 'flagship_70_30'

    const match = await insertMatch(tx, {
      hostId: user.id,
      mode,
      genre,
      platform,
      crossplay,
      gameTitle,
      competitionKind,
      splitKind,
      participants,
      playersRequired: players.value,
      minBackingCents: backing.minCents,
      maxBackingCents: backing.maxCents,
    })
    if (wager > 0 && mode !== 'solo') await recordWagerOffer(tx, match.id, user.id, wager)
    return match
  })
}

/** Takes the open opposing slot of a 1v1 or team match. */
export async function joinMatch(user: ArenaUser, matchId: string, input: { squadId?: unknown; crossplay?: unknown; platform?: unknown }, database: Db = db) {
  assertMatchId(matchId)
  await ensureProfile(user, database)
  return database.transaction(async (tx) => {
    const [match] = await tx.select().from(arenaMatches).where(eq(arenaMatches.id, matchId)).for('update').limit(1)
    if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
    if (match.status !== 'open' || match.mode === 'solo') throw new FintechError(409, 'This match is not open to join.', 'match_closed')

    const existing = await tx.select().from(arenaMatchParticipants).where(eq(arenaMatchParticipants.matchId, matchId))
    if (existing.some((p) => p.side === 'B')) throw new FintechError(409, 'This match is already full.', 'match_full')
    if (existing.some((p) => p.userId === user.id)) throw new FintechError(409, 'You are already in this match.', 'already_joined')

    const platform = oneOf(input.platform ?? match.platform, ARENA_PLATFORMS, 'platform')
    if (platform !== match.platform && !(match.crossplay && input.crossplay === true)) {
      throw new FintechError(409, 'This match is on a different platform.', 'platform_mismatch')
    }

    const wallet = await lockWallet(tx, user.id)
    assertFloor(centsFromDb(wallet.availableBalance))

    let joining: MatchSpec['participants'] = [{ userId: user.id, side: 'B', isCaptain: true }]
    if (match.mode === 'team') {
      if (typeof input.squadId !== 'string') throw new FintechError(400, 'Choose a squad for a team match.', 'invalid_input')
      const { squad, members } = await loadActiveSquad(tx, input.squadId, user.id)
      joining = members.map((m) => ({ userId: m.userId, side: 'B' as const, isCaptain: m.userId === squad.leaderId, squadId: squad.id }))
    }
    if (joining.some((j) => existing.some((p) => p.userId === j.userId))) {
      throw new FintechError(409, 'A squad member is already in this match.', 'already_joined')
    }
    await tx.insert(arenaMatchParticipants).values(joining.map((p) => ({ matchId, userId: p.userId, side: p.side, isCaptain: p.isCaptain, squadId: p.squadId ?? null })))
    const captainA = existing.find((p) => p.side === 'A' && p.isCaptain) ?? existing.find((p) => p.side === 'A')
    const captainB = joining.find((p) => p.isCaptain) ?? joining[0]
    if (captainA && captainB) {
      await lockMatchTicket(tx, {
        matchId,
        player1Id: captainA.userId,
        player2Id: captainB.userId,
        gameTitle: match.gameTitle,
        platform: match.platform,
      })
    }
    return { matchId, joined: joining.length }
  })
}

/** Explicit allowlist of match fields safe to return publicly. New columns stay private until added here. */
function toPublicMatch(match: typeof arenaMatches.$inferSelect) {
  return {
    id: match.id,
    hostId: match.hostId,
    mode: match.mode,
    genre: match.genre,
    gameTitle: match.gameTitle,
    platform: match.platform,
    crossplay: match.crossplay,
    competitionKind: match.competitionKind,
    splitKind: match.splitKind,
    status: match.status,
    flvPlaybackUrl: match.flvPlaybackUrl,
    hlsPlaybackUrl: match.hlsPlaybackUrl,
    winnerId: match.winnerId,
    winnerSide: match.winnerSide,
    maxBackers: match.maxBackers,
    playersRequired: match.playersRequired,
    minBackingCents: match.minBackingCents,
    maxBackingCents: match.maxBackingCents,
    backerCount: match.backerCount,
    escrowTotal: match.escrowTotal,
    platformFee: match.platformFee,
    winnerPayout: match.winnerPayout,
    createdAt: match.createdAt,
    startedAt: match.startedAt,
    settledAt: match.settledAt,
  }
}

/** Public match view. Recomputes playback URLs from the stream key so a later env change takes effect. */
export async function getMatchView(matchId: string, database: Db = db) {
  if (!isUuid(matchId)) return null
  const [match] = await database.select().from(arenaMatches).where(eq(arenaMatches.id, matchId)).limit(1)
  if (!match) return null
  const participants = await database
    .select({ userId: arenaMatchParticipants.userId, side: arenaMatchParticipants.side, isCaptain: arenaMatchParticipants.isCaptain })
    .from(arenaMatchParticipants)
    .where(eq(arenaMatchParticipants.matchId, matchId))
    .orderBy(asc(arenaMatchParticipants.side))
  const urls = playbackUrls(match.streamKey)
  return {
    ...toPublicMatch(match),
    flvPlaybackUrl: urls.flv ?? match.flvPlaybackUrl,
    hlsPlaybackUrl: urls.hls ?? match.hlsPlaybackUrl,
    participants,
  }
}

export async function openMatchesForGenre(genre: ArenaGenre, database: Db = db) {
  const rows = await database
    .select()
    .from(arenaMatches)
    .where(and(eq(arenaMatches.genre, genre), inArray(arenaMatches.status, ['open', 'live'])))
    .limit(50)
  return rows.map(toPublicMatch)
}
