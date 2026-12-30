import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import type { TournamentEvent } from '@/lib/data'
import { logAudit } from '@/lib/audit'
import { createBracket, NAME_PATTERN } from '@/lib/bracket-builder'
import { getEvent, listEvents, validateEventInput } from '@/lib/events'
import { getOrCreateProfile } from '@/lib/profiles'
import { requireStaffRole } from '@/lib/roles'
import { HttpError, type SessionUser } from '@/lib/session'

/** Bracket sizes the bracket builder supports. */
export const PLATFORM_BRACKET_SIZES = [2, 4, 8, 16] as const
const MAX_OPEN_PLATFORM_EVENTS = 20

export type Entrant = { userId: string; name: string }

function entrants() {
  return store().collection('eventEntrants')
}

function votes() {
  return store().collection('eventVotes')
}

function requireStore() {
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
}

/** Shown as the game until the vote is settled when the event starts. */
export const GAME_VOTE_PLACEHOLDER = 'Players vote'
const MIN_GAME_OPTIONS = 2
const MAX_GAME_OPTIONS = 6

/** Splits a list typed one per line or comma separated into 2-6 unique game names, or none when left blank. */
export function parseGameOptions(raw: unknown): string[] {
  const text = typeof raw === 'string' ? raw : ''
  const seen = new Set<string>()
  const options: string[] = []
  for (const part of text.split(/[\n,]/)) {
    const game = part.trim()
    if (!game) continue
    if (game.length > 40) throw new HttpError(400, 'Each game name must be 40 characters or fewer.')
    if (seen.has(game.toLowerCase())) continue
    seen.add(game.toLowerCase())
    options.push(game)
  }
  if (options.length === 0) return []
  if (options.length < MIN_GAME_OPTIONS || options.length > MAX_GAME_OPTIONS) {
    throw new HttpError(400, `Offer between ${MIN_GAME_OPTIONS} and ${MAX_GAME_OPTIONS} games to vote on.`)
  }
  return options
}

/** One tally per option, counting only votes from players who are still registered. */
export async function getGameVotes(
  eventId: string,
  options: string[],
  entrantIds: string[],
): Promise<{ tally: Record<string, number>; ownVotes: Record<string, string> }> {
  const tally: Record<string, number> = Object.fromEntries(options.map((o) => [o, 0]))
  const ownVotes: Record<string, string> = {}
  if (!isStoreConfigured() || options.length === 0) return { tally, ownVotes }
  const registered = new Set(entrantIds)
  const snap = await votes().where('eventId', '==', eventId).get()
  for (const d of snap.docs) {
    const data = d.data()
    const userId = String(data.userId ?? '')
    const game = String(data.game ?? '')
    if (!registered.has(userId) || !(game in tally)) continue
    tally[game] += 1
    ownVotes[userId] = game
  }
  return { tally, ownVotes }
}

async function deleteVotes(eventId: string) {
  const snap = await votes().where('eventId', '==', eventId).get()
  await Promise.all(snap.docs.map((d) => d.ref.delete()))
}

export async function listEntrants(eventId: string): Promise<Entrant[]> {
  if (!isStoreConfigured()) return []
  const snap = await entrants().where('eventId', '==', eventId).get()
  return snap.docs
    .map((d) => {
      const data = d.data()
      const joined = data.joinedAt?.toDate?.() as Date | undefined
      return { userId: String(data.userId ?? ''), name: String(data.name ?? ''), at: joined?.getTime() ?? 0 }
    })
    .sort((a, b) => a.at - b.at)
    .map(({ userId, name }) => ({ userId, name }))
}

export async function listPlatformEvents(): Promise<TournamentEvent[]> {
  return (await listEvents(100)).filter((e) => e.platformHosted)
}

async function requirePlatformEvent(eventId: string): Promise<TournamentEvent> {
  const event = await getEvent(eventId)
  if (!event || !event.platformHosted) throw new HttpError(404, 'Tournament not found.')
  return event
}

export async function createPlatformEvent(actor: SessionUser, raw: Record<string, unknown>): Promise<string> {
  requireStore()
  await requireStaffRole(actor, 'super')
  const gameOptions = parseGameOptions(raw.gameOptions)
  const input = validateEventInput({
    ...raw,
    game: gameOptions.length > 0 ? GAME_VOTE_PLACEHOLDER : raw.game,
    status: 'registering',
  })
  if (!(PLATFORM_BRACKET_SIZES as readonly number[]).includes(input.maxPlayers)) {
    throw new HttpError(400, 'Choose 2, 4, 8 or 16 slots so the bracket fills evenly.')
  }
  const open = (await listPlatformEvents()).filter((e) => e.status === 'registering').length
  if (open >= MAX_OPEN_PLATFORM_EVENTS) {
    throw new HttpError(400, 'Too many open platform tournaments. Start or cancel one first.')
  }
  const ref = await store()
    .collection('events')
    .add({
      ...input,
      ownerId: actor.id,
      ownerName: '2068',
      platformHosted: true,
      gameOptions,
      createdAt: new Date(),
    })
  await logAudit(actor, 'platform_tournament.create', {
    eventId: ref.id,
    name: input.name,
    slots: input.maxPlayers,
    gameOptions,
  })
  return ref.id
}

/** Builds a shuffled bracket from everyone who registered and sets the event live. */
async function startEvent(event: TournamentEvent): Promise<void> {
  const list = await listEntrants(event.id)
  if (!(PLATFORM_BRACKET_SIZES as readonly number[]).includes(list.length)) {
    throw new HttpError(400, `Needs 2, 4, 8 or 16 entrants to start. Currently ${list.length}.`)
  }
  const names = list.map((e) => e.name)
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[names[i], names[j]] = [names[j], names[i]]
  }
  try {
    await createBracket(event.id, names)
  } catch (error) {
    if (!(error instanceof HttpError && error.status === 409)) throw error
  }
  const update: Record<string, unknown> = { status: 'live', updatedAt: new Date() }
  if (event.gameOptions.length > 0) update.game = await pickWinningGame(event, list)
  await store().collection('events').doc(event.id).update(update)
}

/** The most voted game wins. Ties, and an event nobody voted in, are settled at random. */
async function pickWinningGame(event: TournamentEvent, list: Entrant[]): Promise<string> {
  const { tally } = await getGameVotes(
    event.id,
    event.gameOptions,
    list.map((e) => e.userId),
  )
  const top = Math.max(...Object.values(tally))
  const leaders = event.gameOptions.filter((game) => tally[game] === top)
  return leaders[Math.floor(Math.random() * leaders.length)]
}

export async function startPlatformEventAsAdmin(actor: SessionUser, eventId: string): Promise<void> {
  requireStore()
  await requireStaffRole(actor, 'super')
  const event = await requirePlatformEvent(eventId)
  if (event.status !== 'registering' && event.status !== 'upcoming') {
    throw new HttpError(409, 'This tournament has already started.')
  }
  await startEvent(event)
  await logAudit(actor, 'platform_tournament.start', { eventId, name: event.name })
}

export async function cancelPlatformEvent(actor: SessionUser, eventId: string): Promise<void> {
  requireStore()
  await requireStaffRole(actor, 'super')
  const event = await requirePlatformEvent(eventId)
  if (event.status === 'live' || event.status === 'complete') {
    throw new HttpError(409, 'A tournament that has started cannot be cancelled.')
  }
  const list = await entrants().where('eventId', '==', eventId).get()
  await Promise.all(list.docs.map((d) => d.ref.delete()))
  await deleteVotes(eventId)
  await store().collection('events').doc(eventId).delete()
  await logAudit(actor, 'platform_tournament.cancel', { eventId, name: event.name })
}

/** A signed-in player takes a slot. The bracket builds and the event goes live by itself when the last slot fills. */
export async function joinPlatformEvent(
  user: SessionUser,
  eventId: string,
  rawTeamName: string,
): Promise<{ started: boolean }> {
  requireStore()
  const event = await requirePlatformEvent(eventId)
  if (event.status !== 'registering') throw new HttpError(409, 'Registration is closed for this tournament.')

  let name: string
  if (event.format === 'Team') {
    name = rawTeamName.trim()
    if (!name) throw new HttpError(400, 'Enter your team name.')
  } else {
    const profile = await getOrCreateProfile(user)
    name = (profile.tag || user.name || '').trim()
    if (!name) throw new HttpError(400, 'Set your player tag in your profile before registering.')
  }
  if (!NAME_PATTERN.test(name)) {
    throw new HttpError(400, 'Names use letters, numbers, spaces, dots, dashes or underscores (max 24).')
  }

  const current = await listEntrants(eventId)
  if (current.some((e) => e.userId === user.id)) throw new HttpError(409, 'You are already registered.')
  if (current.length >= event.maxPlayers) throw new HttpError(409, 'This tournament is full.')
  if (current.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, 'That name is already taken in this tournament.')
  }

  const ref = entrants().doc(`${eventId}_${user.id}`)
  await ref.set({ eventId, userId: user.id, name, joinedAt: new Date() })

  // Two players can race for the last slot: the latest writers back out if they overshot.
  const after = await listEntrants(eventId)
  const position = after.findIndex((e) => e.userId === user.id)
  if (position === -1 || position >= event.maxPlayers) {
    await ref.delete()
    throw new HttpError(409, 'This tournament just filled up.')
  }
  if (after.length >= event.maxPlayers && position === event.maxPlayers - 1) {
    const fresh = await getEvent(eventId)
    if (fresh && fresh.status === 'registering') {
      await startEvent(fresh)
      return { started: true }
    }
  }
  return { started: false }
}

export async function leavePlatformEvent(user: SessionUser, eventId: string): Promise<void> {
  requireStore()
  const event = await requirePlatformEvent(eventId)
  if (event.status !== 'registering') throw new HttpError(409, 'The bracket is already set, so you cannot leave now.')
  await entrants().doc(`${eventId}_${user.id}`).delete()
  await votes().doc(`${eventId}_${user.id}`).delete()
}

/** A registered player picks the game they want. They can change it until the event starts. */
export async function voteForGame(user: SessionUser, eventId: string, game: string): Promise<void> {
  requireStore()
  const event = await requirePlatformEvent(eventId)
  if (event.gameOptions.length === 0) throw new HttpError(400, 'The game for this tournament is already set.')
  if (event.status !== 'registering') throw new HttpError(409, 'Voting is closed for this tournament.')
  if (!event.gameOptions.includes(game)) throw new HttpError(400, 'Choose one of the listed games.')
  const current = await listEntrants(eventId)
  if (!current.some((e) => e.userId === user.id)) {
    throw new HttpError(403, 'Register for the tournament to vote on the game.')
  }
  await votes().doc(`${eventId}_${user.id}`).set({ eventId, userId: user.id, game, votedAt: new Date() })
}
