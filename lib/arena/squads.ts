import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { notifications, squadMembers, squads, userProfiles, type ArenaPlatform } from '@/lib/db/schema'
import { oneOf } from '@/lib/arena/matches'
import type { Db, Tx } from '@/lib/fintech/db'
import { isUniqueViolation } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { ARENA_PLATFORMS } from '@/lib/fintech/policy'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'

export const MIN_SQUAD_SIZE = 2
export const MAX_SQUAD_SIZE = 5

const NAME = /^[A-Za-z0-9 _.-]{3,30}$/

export type SquadInvite = { username: unknown; platform: unknown; gamertag: unknown }

function parseGamertag(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9 _.#-]{2,32}$/.test(value.trim())) {
    throw new FintechError(400, 'Enter a valid gamertag.', 'invalid_input')
  }
  return value.trim()
}

/**
 * A squad starts "pending" and becomes "active" only once every member row has unanimous_approved = true.
 * The leader's own row is approved on creation; every invited member must accept.
 */
async function reconcileStatus(tx: Tx, squadId: string) {
  const members = await tx.select().from(squadMembers).where(eq(squadMembers.squadId, squadId))
  const unanimous = members.length >= MIN_SQUAD_SIZE && members.every((m) => m.unanimousApproved)
  await tx
    .update(squads)
    .set(unanimous ? { status: 'active', activatedAt: sql`coalesce(${squads.activatedAt}, now())` } : { status: 'pending', activatedAt: null })
    .where(and(eq(squads.id, squadId), sql`${squads.status} <> 'disbanded'`))
  return unanimous ? ('active' as const) : ('pending' as const)
}

export async function createSquad(
  user: ArenaUser,
  input: { name: unknown; platform: unknown; gamertag: unknown; invites?: unknown },
  database: Db = db,
) {
  if (typeof input.name !== 'string' || !NAME.test(input.name.trim())) {
    throw new FintechError(400, 'Squad names are 3-30 letters, numbers or spaces.', 'invalid_input')
  }
  const platform = oneOf(input.platform, ARENA_PLATFORMS, 'platform')
  const gamertag = parseGamertag(input.gamertag)
  const invites = Array.isArray(input.invites) ? (input.invites as SquadInvite[]) : []
  if (invites.length + 1 > MAX_SQUAD_SIZE) throw new FintechError(400, `Squads hold at most ${MAX_SQUAD_SIZE} players.`, 'invalid_input')

  await ensureProfile(user, database)
  try {
    return await database.transaction(async (tx) => {
      const [squad] = await tx.insert(squads).values({ name: input.name as string, leaderId: user.id }).returning()
      await tx.insert(squadMembers).values({
        squadId: squad.id,
        userId: user.id,
        platform,
        gamertag,
        unanimousApproved: true,
        respondedAt: new Date(),
      })
      for (const invite of invites) await inviteInTx(tx, squad.id, user.id, invite)
      const status = await reconcileStatus(tx, squad.id)
      return { squadId: squad.id, status }
    })
  } catch (error) {
    if (isUniqueViolation(error)) throw new FintechError(409, 'That squad name or member is already taken.', 'duplicate')
    throw error
  }
}

async function inviteInTx(tx: Tx, squadId: string, leaderId: string, invite: SquadInvite) {
  if (typeof invite.username !== 'string') throw new FintechError(400, 'Invite a player by username.', 'invalid_input')
  const platform = oneOf(invite.platform, ARENA_PLATFORMS, 'platform')
  const gamertag = parseGamertag(invite.gamertag)
  const [target] = await tx
    .select({ userId: userProfiles.userId })
    .from(userProfiles)
    .where(sql`lower(${userProfiles.username}) = ${invite.username.toLowerCase()}`)
    .limit(1)
  if (!target) throw new FintechError(404, `No player named ${invite.username}.`, 'player_not_found')
  if (target.userId === leaderId) throw new FintechError(400, 'You are already in the squad.', 'invalid_input')
  const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(squadMembers).where(eq(squadMembers.squadId, squadId))
  if (count >= MAX_SQUAD_SIZE) throw new FintechError(400, `Squads hold at most ${MAX_SQUAD_SIZE} players.`, 'invalid_input')
  await tx.insert(squadMembers).values({ squadId, userId: target.userId, platform, gamertag })
  await tx.insert(notifications).values({
    userId: target.userId,
    type: 'match_invite',
    title: 'Squad invite',
    message: 'You were invited to join a squad. Approve it to make the squad playable.',
    link: `/squads/${squadId}`,
  })
}

export async function inviteToSquad(user: ArenaUser, squadId: string, invite: SquadInvite, database: Db = db) {
  try {
    return await database.transaction(async (tx) => {
      const [squad] = await tx.select().from(squads).where(eq(squads.id, squadId)).for('update').limit(1)
      if (!squad || squad.leaderId !== user.id) throw new FintechError(403, 'Only the squad leader can invite players.', 'not_squad_leader')
      if (squad.status === 'disbanded') throw new FintechError(409, 'This squad was disbanded.', 'squad_disbanded')
      await inviteInTx(tx, squadId, user.id, invite)
      return { status: await reconcileStatus(tx, squadId) }
    })
  } catch (error) {
    if (isUniqueViolation(error)) throw new FintechError(409, 'That player is already in the squad.', 'duplicate')
    throw error
  }
}

/** A member accepts or declines. Accepting flips unanimous_approved; the squad activates when everyone has. */
export async function respondToSquadInvite(user: ArenaUser, squadId: string, approve: boolean, database: Db = db) {
  return database.transaction(async (tx) => {
    const [squad] = await tx.select().from(squads).where(eq(squads.id, squadId)).for('update').limit(1)
    if (!squad || squad.status === 'disbanded') throw new FintechError(404, 'Squad not found.', 'squad_not_found')
    const [member] = await tx
      .select()
      .from(squadMembers)
      .where(and(eq(squadMembers.squadId, squadId), eq(squadMembers.userId, user.id)))
      .limit(1)
    if (!member) throw new FintechError(404, 'You were not invited to this squad.', 'not_invited')
    await tx
      .update(squadMembers)
      .set({ unanimousApproved: approve, declinedAt: approve ? null : new Date(), respondedAt: new Date() })
      .where(and(eq(squadMembers.squadId, squadId), eq(squadMembers.userId, user.id)))
    return { status: await reconcileStatus(tx, squadId) }
  })
}

/** Squad details (including gamertags) are visible only to the leader and invited members; others get null. */
export async function getSquad(squadId: string, viewerId: string, database: Db = db) {
  const [squad] = await database.select().from(squads).where(eq(squads.id, squadId)).limit(1)
  if (!squad) return null
  if (squad.leaderId !== viewerId) {
    const [membership] = await database
      .select({ userId: squadMembers.userId })
      .from(squadMembers)
      .where(and(eq(squadMembers.squadId, squadId), eq(squadMembers.userId, viewerId)))
      .limit(1)
    if (!membership) return null
  }
  const members = await database
    .select({
      userId: squadMembers.userId,
      username: userProfiles.username,
      platform: squadMembers.platform,
      gamertag: squadMembers.gamertag,
      unanimousApproved: squadMembers.unanimousApproved,
      declinedAt: squadMembers.declinedAt,
    })
    .from(squadMembers)
    .innerJoin(userProfiles, eq(userProfiles.userId, squadMembers.userId))
    .where(eq(squadMembers.squadId, squadId))
  const platforms = [...new Set(members.map((m) => m.platform))] as ArenaPlatform[]
  return { ...squad, members, platforms, crossplay: platforms.length > 1 }
}
