import { and, asc, eq, gt } from 'drizzle-orm'
import { db } from '@/lib/db'
import { arenaMatchBackers, arenaMatchParticipants, arenaMatches, matchChatMessages, userProfiles } from '@/lib/db/schema'
import { assertMatchId } from '@/lib/arena/ids'
import { parseProofUrl } from '@/lib/fintech/settlement'
import type { Db } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'

const MAX_BODY = 500
const PAGE = 100

/**
 * The match room is private to the host, the players and the backers. A uniform 404 avoids revealing
 * which match ids exist to anyone outside it.
 */
async function assertMatchMember(userId: string, matchId: string, database: Db) {
  assertMatchId(matchId)
  const [match] = await database
    .select({ id: arenaMatches.id, status: arenaMatches.status, hostId: arenaMatches.hostId })
    .from(arenaMatches)
    .where(eq(arenaMatches.id, matchId))
    .limit(1)
  if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
  if (match.hostId !== userId) {
    const [player] = await database
      .select({ userId: arenaMatchParticipants.userId })
      .from(arenaMatchParticipants)
      .where(and(eq(arenaMatchParticipants.matchId, matchId), eq(arenaMatchParticipants.userId, userId)))
      .limit(1)
    if (!player) {
      const [backer] = await database
        .select({ id: arenaMatchBackers.id })
        .from(arenaMatchBackers)
        .where(and(eq(arenaMatchBackers.matchId, matchId), eq(arenaMatchBackers.backerId, userId)))
        .limit(1)
      if (!backer) throw new FintechError(404, 'Match not found.', 'match_not_found')
    }
  }
  return match
}

export async function postChatMessage(user: ArenaUser, matchId: string, input: { body?: unknown; screenshotUrl?: unknown }, database: Db = db) {
  const body = typeof input.body === 'string' ? input.body.trim().slice(0, MAX_BODY) : ''
  const attachmentUrl = parseProofUrl(input.screenshotUrl)
  if (!body && !attachmentUrl) throw new FintechError(400, 'Write a message or attach a screenshot.', 'invalid_input')
  await ensureProfile(user, database)
  const match = await assertMatchMember(user.id, matchId, database)
  if (match.status === 'cancelled') throw new FintechError(409, 'This match is closed.', 'match_closed')
  const [message] = await database
    .insert(matchChatMessages)
    .values({ matchId, userId: user.id, kind: attachmentUrl ? 'screenshot_proof' : 'text', body, attachmentUrl })
    .returning()
  return message
}

/** Cursor-paged by message id so clients can poll with `after=<last id>`. Bodies render as text only. */
export async function listChatMessages(user: ArenaUser, matchId: string, after = 0, database: Db = db) {
  await assertMatchMember(user.id, matchId, database)
  return database
    .select({
      id: matchChatMessages.id,
      kind: matchChatMessages.kind,
      body: matchChatMessages.body,
      attachmentUrl: matchChatMessages.attachmentUrl,
      createdAt: matchChatMessages.createdAt,
      username: userProfiles.username,
      avatarUrl: userProfiles.avatarUrl,
    })
    .from(matchChatMessages)
    .leftJoin(userProfiles, eq(userProfiles.userId, matchChatMessages.userId))
    .where(and(eq(matchChatMessages.matchId, matchId), gt(matchChatMessages.id, after)))
    .orderBy(asc(matchChatMessages.id))
    .limit(PAGE)
}
