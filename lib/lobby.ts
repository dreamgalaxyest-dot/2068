import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import type { Transaction, DocumentData } from '@/lib/db/doc-store'
import { assertNotLocked } from '@/lib/account-lock'
import { logAudit } from '@/lib/audit'
import { pool } from '@/lib/db'
import { assertIdentityVerified } from '@/lib/identity'
import { createNotifications, type NewNotification } from '@/lib/notifications'
import { creditPointsInTx } from '@/lib/points'
import { srPointsFor } from '@/lib/progression'
import { recordLobbyResultHistory } from '@/lib/stats'
import { listStaff } from '@/lib/roles'
import { HttpError, isAdmin, type SessionUser } from '@/lib/session'
import { FintechError } from '@/lib/fintech/errors'
import {
  InsufficientStakeError,
  TicketLockedError,
  assertCanCoverStake,
  cancelOpenMatchTicket,
  clearMatchTicketOpponent,
  confirmMatchTicketOpponent,
  createMatchTicket,
  isMatchTicketLocked,
  setMatchTicketOpponent,
  settleMatchTicket,
  updateMatchTicketSetup,
} from '@/lib/social/match-tickets'
import { SR_WIN_AWARD } from '@/lib/social/odds'
import { parseWagerCb } from '@/lib/social/wagers'
import { parseStreamUrl } from '@/lib/stream-embed'
import {
  ACTIVE_AUTO_STATUSES,
  autoMatchFromDoc,
  type AutoMatch,
  type LobbyFormat,
  type LobbyMember,
  type LobbyStream,
} from '@/lib/queue'

const db = () => store()
const matches = () => db().collection('autoMatches')
const stateOf = (userId: string) => db().collection('playerState').doc(userId)

export const LOBBY_FORMATS: { id: LobbyFormat; label: string }[] = [
  { id: 'team', label: 'Team' },
  { id: '1v1', label: '1v1' },
  { id: 'koth', label: 'King of the Hill' },
]
const TEAM_SIDE_LIMIT = 5
const BR_PARTICIPATION = 5

const sideLimit = (format: LobbyFormat) => (format === 'team' ? TEAM_SIDE_LIMIT : 1)

function cleanId(id: string): string {
  if (!/^[A-Za-z0-9]{1,64}$/.test(id)) throw new HttpError(404, 'Lobby not found.')
  return id
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** Lobby streams are limited to YouTube and Twitch, and only the validated platform + id is stored. */
export function toLobbyStream(raw: unknown): LobbyStream {
  const parsed = parseStreamUrl(typeof raw === 'string' ? raw : '')
  if ('error' in parsed) throw new HttpError(400, parsed.error)
  const { platform, kind, externalId } = parsed.source
  if (platform !== 'youtube' && platform !== 'twitch') throw new HttpError(400, 'Go Live supports YouTube and Twitch links only.')
  const url =
    platform === 'twitch'
      ? kind === 'channel'
        ? `https://www.twitch.tv/${externalId}`
        : `https://www.twitch.tv/videos/${externalId}`
      : kind === 'channel'
        ? `https://www.youtube.com/channel/${externalId}`
        : `https://www.youtube.com/watch?v=${externalId}`
  return { platform, kind, externalId, url }
}

function parseFormat(raw: unknown): LobbyFormat {
  if (raw === 'team' || raw === '1v1' || raw === 'koth') return raw
  throw new HttpError(400, 'Choose Team, 1v1 or King of the Hill.')
}

async function activeMatchOf(tx: Transaction, userId: string): Promise<string | null> {
  const state = await tx.get(stateOf(userId))
  const id = state.data()?.matchId
  if (typeof id !== 'string') return null
  const snap = await tx.get(matches().doc(id))
  return snap.exists && ACTIVE_AUTO_STATUSES.includes(snap.data()?.status) ? id : null
}

/** Admins and moderators who should review submitted results. */
async function adminRecipientIds(): Promise<string[]> {
  const ids = new Set<string>()
  try {
    for (const member of await listStaff()) {
      if (member.roles.includes('super') || member.roles.includes('moderation')) ids.add(member.userId)
    }
    const emails = (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
    if (emails.length) {
      const { rows } = await pool.query('SELECT id FROM "user" WHERE lower(email) = ANY($1)', [emails])
      for (const row of rows) ids.add(String(row.id))
    }
  } catch (error) {
    console.error('[lobby] admin recipients failed', error)
  }
  return [...ids]
}

export type SetupInput = { format?: unknown; game?: unknown; notForFame?: unknown; streamUrl?: unknown; stakeCb?: unknown }

/** Turns stake and ticket-lock failures into the HTTP errors the routes already understand. */
function ticketHttpError(error: unknown): unknown {
  if (error instanceof InsufficientStakeError) return new HttpError(402, error.message)
  if (error instanceof FintechError) return new HttpError(error.status, error.message)
  if (error instanceof TicketLockedError) return new HttpError(409, error.message)
  return error
}

/** Both sides confirmed and the lobby is live: record the opponent, escrow both stakes and lock the ticket in stone. */
async function lockTicketIfLive(id: string) {
  const lobby = await getLobbyMatch(cleanId(id))
  if (!lobby || lobby.status !== 'live') return
  const opponent = lobby.members.find((m) => m.state === 'admitted' && m.id !== lobby.hostId)
  if (!opponent) return
  try {
    await confirmMatchTicketOpponent(lobby.id, opponent.id)
  } catch (error) {
    console.error('[lobby] ticket lock failed', error)
    // Stakes could not be escrowed, so the match must not stay live with an unlocked ticket.
    await matches()
      .doc(lobby.id)
      .update({ status: 'matched', startedAt: null })
      .catch((rollbackError) => console.error('[lobby] live rollback failed', rollbackError))
    throw ticketHttpError(error)
  }
}

async function assertStakeCovered(id: string, userIds: string[]) {
  try {
    for (const userId of userIds) await assertCanCoverStake(cleanId(id), userId)
  } catch (error) {
    throw ticketHttpError(error)
  }
}

function applySetup(input: SetupInput, current: { format: LobbyFormat; game: string; notForFame: boolean; stream: LobbyStream | null }) {
  const next = { ...current }
  if (input.format !== undefined) next.format = parseFormat(input.format)
  if (input.game !== undefined) next.game = cleanText(input.game, 60)
  // Not for Fame (bragging rights only: 100% CloutBucks CB + SR/BR points, never cash) is the universal rule.
  next.notForFame = true
  if (typeof input.streamUrl === 'string') next.stream = input.streamUrl.trim() ? toLobbyStream(input.streamUrl) : null
  return next
}

/** Go Live: the host opens a lobby anyone can request to join, optionally already attached to a stream. */
export async function createOpenLobby(user: SessionUser, input: SetupInput): Promise<string> {
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
  await assertNotLocked(user.id)
  await assertIdentityVerified(user.id)
  const setup = applySetup(input, { format: '1v1', game: '', notForFame: true, stream: null })

  // Team lobbies have no single pot, so stakes apply to 1v1 and King of the Hill tickets only.
  const stakeCb = setup.format === 'team' ? 0 : parseStake(input.stakeCb)

  const ref = matches().doc()
  // The host's stake is held in escrow the moment the ticket exists; an unaffordable stake stops the lobby from opening.
  try {
    await createMatchTicket({
      matchId: ref.id,
      player1Id: user.id,
      gameTitle: setup.game,
      matchType: setup.format === 'team' ? 'Team' : setup.format === 'koth' ? 'King of the Hill' : '1v1',
      wagerCb: stakeCb,
    })
  } catch (error) {
    console.error('[lobby] ticket creation failed', error)
    if (stakeCb > 0) throw ticketHttpError(error)
  }
  try {
    await openLobbyDoc(user, ref, setup)
  } catch (error) {
    await cancelOpenMatchTicket(ref.id).catch((refundError) => console.error('[lobby] stake refund failed', refundError))
    throw error
  }
  return ref.id
}

function parseStake(value: unknown): number {
  try {
    return parseWagerCb(value)
  } catch (error) {
    throw ticketHttpError(error)
  }
}

async function openLobbyDoc(user: SessionUser, ref: ReturnType<typeof matches>['doc'] extends (...args: never[]) => infer R ? R : never, setup: ReturnType<typeof applySetup>) {
  await db().runTransaction(async (tx) => {
    if (await activeMatchOf(tx, user.id)) throw new HttpError(409, 'Finish or leave your current match first.')
    const now = new Date()
    tx.create(ref, {
      mode: setup.format === 'team' ? 'team' : 'duel',
      region: '',
      status: 'matched',
      hostId: user.id,
      format: setup.format,
      game: setup.game,
      notForFame: setup.notForFame,
      open: true,
      stream: setup.stream,
      resultStatus: 'none',
      members: [{ id: user.id, name: user.name, side: 'A', state: 'admitted' }],
      players: [{ id: user.id, name: user.name }],
      playerIds: [user.id],
      createdAt: now,
    })
    tx.set(stateOf(user.id), { matchId: ref.id, updatedAt: now })
  })
}

type Mutation = (match: AutoMatch, tx: Transaction) => { update: Record<string, unknown>; notify?: NewNotification[]; clearFor?: string[]; setFor?: string[] } | void

/** Loads the lobby inside a transaction, runs the rule, and writes back the members/players arrays consistently. */
async function mutate(id: string, run: Mutation, preload?: (tx: Transaction) => Promise<void>) {
  if (!isStoreConfigured()) throw new HttpError(503, 'The database is not configured yet.')
  const ref = matches().doc(cleanId(id))
  const outcome = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) throw new HttpError(404, 'Lobby not found.')
    if (preload) await preload(tx)
    const match = autoMatchFromDoc(snap.id, snap.data() ?? {})
    const result = run(match, tx)
    if (!result) return { notify: [] as NewNotification[], match }
    tx.update(ref, result.update as DocumentData)
    const now = new Date()
    for (const userId of result.setFor ?? []) tx.set(stateOf(userId), { matchId: ref.id, updatedAt: now })
    for (const userId of result.clearFor ?? []) tx.delete(stateOf(userId))
    return { notify: result.notify ?? [], match }
  })
  await createNotifications(outcome.notify)
  return outcome.match
}

function membersToDoc(members: LobbyMember[]) {
  const admitted = members.filter((m) => m.state === 'admitted')
  return {
    members,
    players: admitted.map((m) => ({ id: m.id, name: m.name })),
    playerIds: admitted.map((m) => m.id),
  }
}

const lobbyLink = (id: string) => `/lobby/${id}`

export async function updateSetup(user: SessionUser, id: string, input: SetupInput) {
  if (await isMatchTicketLocked(cleanId(id))) throw new HttpError(409, new TicketLockedError().message)
  if (input.stakeCb !== undefined) throw new HttpError(409, 'The stake is fixed when the ticket is created and cannot be changed.')
  const match = await mutate(id, (match) => {
    if (match.hostId !== user.id) throw new HttpError(403, 'Only the host can change the match setup.')
    if (match.status !== 'matched') throw new HttpError(409, 'The match has already started.')
    const next = applySetup(input, match)
    if (next.format !== 'team' && next.format !== match.format) {
      // Shrinking to a one-per-side format: keep the first admitted player on each side, move the rest back to pending.
      const kept: Record<string, boolean> = { A: false, B: false }
      const members = match.members.map((m) => {
        if (m.state !== 'admitted' || !m.side || m.id === match.hostId) {
          if (m.id === match.hostId && m.side) kept[m.side] = true
          return m
        }
        if (kept[m.side]) return { ...m, state: 'pending' as const }
        kept[m.side] = true
        return m
      })
      return { update: { format: next.format, mode: 'duel', game: next.game, notForFame: next.notForFame, stream: next.stream, ...membersToDoc(members) } }
    }
    return {
      update: {
        format: next.format,
        mode: next.format === 'team' ? 'team' : 'duel',
        game: next.game,
        notForFame: next.notForFame,
        stream: next.stream,
      },
    }
  })

  const gameTitle = input.game !== undefined ? cleanText(input.game, 60) : match.game
  const format = input.format !== undefined ? parseFormat(input.format) : match.format
  await updateMatchTicketSetup(id, {
    gameTitle,
    matchType: format === 'team' ? 'Team' : format === 'koth' ? 'King of the Hill' : '1v1',
  }).catch((error) => console.error('[lobby] ticket setup update failed', error))
  return match
}

/**
 * Open match join: a non-host locks directly into the open opponent slot of a public (Go Live) lobby without
 * waiting for host admission. Paired/private lobbies keep the pick-a-side + admit flow.
 */
export async function acceptChallenge(user: SessionUser, id: string) {
  await assertNotLocked(user.id)
  await assertIdentityVerified(user.id)
  await assertStakeCovered(id, [user.id])
  const match = await mutate(
    id,
    (match) => {
      if (match.status !== 'matched') throw new HttpError(409, 'This match is no longer accepting players.')
      if (match.hostId === user.id) throw new HttpError(400, 'You are the host of this match.')
      const existing = match.members.find((m) => m.id === user.id)
      if (existing?.state === 'admitted') return
      if (!existing && !match.open) throw new HttpError(403, 'This lobby is invite-only. Pick a side to ask the host.')
      const taken = (side: 'A' | 'B') => match.members.filter((m) => m.state === 'admitted' && m.side === side).length
      const side: 'A' | 'B' = taken('B') === 0 ? 'B' : taken('A') === 0 ? 'A' : 'B'
      if (taken(side) >= sideLimit(match.format)) throw new HttpError(409, 'This lobby is full.')
      const members: LobbyMember[] = existing
        ? match.members.map((m) => (m.id === user.id ? { ...m, side } : m))
        : [...match.members, { id: user.id, name: user.name, side, state: 'admitted' as const }]
      const next: LobbyMember[] = existing
        ? members.map((m) => (m.id === user.id ? { ...m, side, state: 'admitted' as const } : m))
        : members
      const admitted = next.filter((m) => m.state === 'admitted' && m.side)
      const sidesFilled = (['A', 'B'] as const).every((s) => admitted.some((m) => m.side === s))
      const waiting = next.some((m) => m.state === 'pending' || m.state === 'invited')
      const update: Record<string, unknown> = { ...membersToDoc(next), notForFame: true }
      if (sidesFilled && !waiting) {
        update.status = 'live'
        update.startedAt = new Date()
      }
      return {
        update,
        notify: [
          {
            userId: match.hostId,
            type: 'match_invite',
            title: `${user.name} accepted your challenge`,
            message: `${user.name} locked into the opponent slot.`,
            link: lobbyLink(match.id),
          },
          {
            userId: user.id,
            type: 'match_status',
            title: sidesFilled && !waiting ? 'Match started' : 'You joined the match',
            message: sidesFilled && !waiting ? 'Both players are locked in. The match is live.' : 'You are locked into the opponent slot.',
            link: lobbyLink(match.id),
          },
        ],
      }
    },
    async (tx) => {
      if (await activeMatchOf(tx, user.id)) {
        const own = await tx.get(matches().doc(cleanId(id)))
        const inThis = own.exists && Array.isArray(own.data()?.members) && own.data()?.members.some((m: { id: string }) => m.id === user.id)
        if (!inThis) throw new HttpError(409, 'Finish or leave your current match first.')
      }
    },
  )
  await setMatchTicketOpponent(id, user.id).catch((error) => console.error('[lobby] ticket opponent update failed', error))
  await lockTicketIfLive(id)
  return match
}

/** Reads any lobby document by id (open, live or archived), regardless of membership. */
export async function getLobbyMatch(id: string): Promise<AutoMatch | null> {
  if (!isStoreConfigured() || !/^[A-Za-z0-9]{1,64}$/.test(id)) return null
  const snap = await matches().doc(id).get()
  return snap.exists ? autoMatchFromDoc(snap.id, snap.data() ?? {}) : null
}

/** Open Go Live lobbies waiting for an opponent, newest first. */
export async function listOpenLobbies(limit = 40): Promise<AutoMatch[]> {
  if (!isStoreConfigured()) return []
  try {
    const snap = await matches().where('open', '==', true).limit(200).get()
    return snap.docs
      .map((doc) => autoMatchFromDoc(doc.id, doc.data() ?? {}))
      .filter((m) => m.status === 'matched' || m.status === 'live')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
  } catch (error) {
    console.error('[lobby] open lobby list failed', error)
    return []
  }
}

/** Chooses a side and asks the host to admit the player. Invited (auto-matched) players and open-lobby visitors both use this. */
export async function joinLobby(user: SessionUser, id: string, side: unknown) {
  if (side !== 'A' && side !== 'B') throw new HttpError(400, 'Pick a side to join.')
  await assertNotLocked(user.id)
  await assertIdentityVerified(user.id)
  const match = await mutate(
    id,
    (match) => {
      if (match.status !== 'matched') throw new HttpError(409, 'This match is no longer accepting players.')
      const existing = match.members.find((m) => m.id === user.id)
      if (!existing && !match.open) throw new HttpError(403, 'This lobby is invite-only.')
      if (existing?.state === 'admitted') throw new HttpError(409, 'You are already in this match.')
      if (!existing && match.members.length >= TEAM_SIDE_LIMIT * 2) throw new HttpError(409, 'This lobby is full.')
      const members: LobbyMember[] = existing
        ? match.members.map((m) => (m.id === user.id ? { ...m, side, state: 'pending' } : m))
        : [...match.members, { id: user.id, name: user.name, side, state: 'pending' }]
      return {
        update: { members },
        notify: [
          {
            userId: match.hostId,
            type: 'match_invite',
            title: 'Player wants to join',
            message: `${user.name} picked side ${side} and is waiting to be admitted.`,
            link: lobbyLink(match.id),
          },
        ],
      }
    },
    async (tx) => {
      if (await activeMatchOf(tx, user.id)) {
        const own = await tx.get(matches().doc(cleanId(id)))
        const inThis = own.exists && Array.isArray(own.data()?.members) && own.data()?.members.some((m: { id: string }) => m.id === user.id)
        if (!inThis) throw new HttpError(409, 'Finish or leave your current match first.')
      }
    },
  )
  if (match.hostId !== user.id) {
    await setMatchTicketOpponent(id, user.id).catch((error) => console.error('[lobby] ticket opponent update failed', error))
  }
  return match
}

type AdmitTarget = string | 'all'

/** Host admits one pending player or everyone. The match starts instantly once nobody is left waiting. */
export async function admitPlayers(user: SessionUser, id: string, target: AdmitTarget) {
  const before = await getLobbyMatch(cleanId(id))
  if (before) {
    const joining = before.members.filter((m) => m.state === 'pending' && m.id !== before.hostId && (target === 'all' || m.id === target))
    await assertStakeCovered(id, joining.map((m) => m.id))
  }
  const result = await mutate(id, (match, tx) => {
    if (match.hostId !== user.id) throw new HttpError(403, 'Only the host can admit players.')
    if (match.status !== 'matched') throw new HttpError(409, 'The match has already started.')
    const limit = sideLimit(match.format)
    const members = match.members.map((m) => ({ ...m }))
    const admittedNow: LobbyMember[] = []
    for (const m of members) {
      if (m.state !== 'pending' || !m.side) continue
      if (target !== 'all' && m.id !== target) continue
      const onSide = members.filter((x) => x.state === 'admitted' && x.side === m.side).length
      if (onSide >= limit) {
        if (target !== 'all') throw new HttpError(409, `Side ${m.side} is full for this format.`)
        continue
      }
      m.state = 'admitted'
      admittedNow.push(m)
    }
    if (!admittedNow.length) throw new HttpError(409, 'Nobody is waiting to be admitted.')

    const notify: NewNotification[] = admittedNow.map((m) => ({
      userId: m.id,
      type: 'match_invite',
      title: 'You are in',
      message: 'The host admitted you. Get ready for the match.',
      link: lobbyLink(match.id),
    }))
    const update: Record<string, unknown> = { ...membersToDoc(members) }
    const setFor = admittedNow.map((m) => m.id)

          const waiting = members.some((m) => m.state === 'pending' || m.state === 'invited')
    const sidesFilled = (['A', 'B'] as const).every((s) => members.some((m) => m.state === 'admitted' && m.side === s))
    if (!waiting && sidesFilled) {
      update.status = 'live'
      update.startedAt = new Date()
      for (const m of members.filter((x) => x.state === 'admitted')) {
        notify.push({
          userId: m.id,
          type: 'match_status',
          title: 'Match started',
          message: match.stream ? `Join the host's ${match.stream.platform === 'twitch' ? 'Twitch' : 'YouTube'} stream now.` : 'The match is live.',
          link: lobbyLink(match.id),
        })
      }
    }
    void tx
    return { update, notify, setFor }
  })
  await lockTicketIfLive(id)
  return result
}

export async function rejectPlayer(user: SessionUser, id: string, targetId: string) {
  const match = await mutate(id, (match) => {
    if (match.hostId !== user.id) throw new HttpError(403, 'Only the host can remove players.')
    if (match.status !== 'matched') throw new HttpError(409, 'The match has already started.')
    if (targetId === match.hostId) throw new HttpError(400, 'The host cannot be removed.')
    const target = match.members.find((m) => m.id === targetId)
    if (!target) throw new HttpError(404, 'Player is not in this lobby.')
    const members = match.members.filter((m) => m.id !== targetId)
    return {
      update: membersToDoc(members),
      clearFor: [targetId],
      notify: [{ userId: targetId, type: 'match_status', title: 'Removed from lobby', message: 'The host removed you from the match lobby.', link: null }],
    }
  })
  await clearMatchTicketOpponent(id, targetId).catch((error) => console.error('[lobby] ticket opponent clear failed', error))
  return match
}

/** Host can launch as soon as both sides have an admitted player, ignoring anyone still waiting. */
export async function startLobby(user: SessionUser, id: string) {
  const before = await getLobbyMatch(cleanId(id))
  if (before) {
    await assertStakeCovered(id, before.members.filter((m) => m.state === 'admitted' && m.id !== before.hostId).map((m) => m.id))
  }
  const result = await mutate(id, (match) => {
    if (match.hostId !== user.id) throw new HttpError(403, 'Only the host can start the match.')
    if (match.status !== 'matched') throw new HttpError(409, 'The match has already started.')
    if (!match.game) throw new HttpError(400, 'Pick the game before starting.')
    const admitted = match.members.filter((m) => m.state === 'admitted')
    const sidesFilled = (['A', 'B'] as const).every((s) => admitted.some((m) => m.side === s))
    if (!sidesFilled) throw new HttpError(400, 'Both sides need at least one admitted player.')
    const members = match.members.filter((m) => m.state === 'admitted')
    const dropped = match.members.filter((m) => m.state !== 'admitted').map((m) => m.id)
    return {
      update: { status: 'live', startedAt: new Date(), ...membersToDoc(members) },
      clearFor: dropped,
      notify: admitted.map((m) => ({
        userId: m.id,
        type: 'match_status' as const,
        title: 'Match started',
        message: match.stream ? `Join the host's ${match.stream.platform === 'twitch' ? 'Twitch' : 'YouTube'} stream now.` : 'The match is live.',
        link: lobbyLink(match.id),
      })),
    }
  })
  await lockTicketIfLive(id)
  return result
}

/** Non-hosts leave; when the host leaves a lobby that has not started, the lobby is cancelled for everyone. */
export async function leaveLobby(user: SessionUser, id: string) {
  const match = await mutate(id, (match) => {
    if (match.status !== 'matched') throw new HttpError(409, 'The match has already started. Submit the result instead.')
    const me = match.members.find((m) => m.id === user.id)
    if (!me) throw new HttpError(403, 'You are not in this lobby.')
    if (match.hostId === user.id) {
      const others = match.members.filter((m) => m.id !== user.id)
      return {
        update: { status: 'cancelled', cancelledAt: new Date() },
        clearFor: match.members.map((m) => m.id),
        notify: others.map((m) => ({
          userId: m.id,
          type: 'match_status' as const,
          title: 'Lobby closed',
          message: `${user.name} closed the match lobby.`,
          link: null,
        })),
      }
    }
    return {
      update: membersToDoc(match.members.filter((m) => m.id !== user.id)),
      clearFor: [user.id],
      notify: [{ userId: match.hostId, type: 'match_status', title: 'Player left', message: `${user.name} left the lobby.`, link: lobbyLink(match.id) }],
    }
  })
  if (match.hostId !== user.id) {
    await clearMatchTicketOpponent(id, user.id).catch((error) => console.error('[lobby] ticket opponent clear failed', error))
  } else {
    // The lobby closed before both sides were confirmed, so the ticket was never locked: return the host's stake.
    await cancelOpenMatchTicket(cleanId(id)).catch((error) => console.error('[lobby] stake refund failed', error))
  }
  return match
}

export type ResultInput = { winnerSide: unknown; scoreA?: unknown; scoreB?: unknown; note?: unknown }

const score = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 9999 ? Math.floor(n) : null
}

/** Any admitted participant logs the outcome; the match moves to `complete` and an admin is notified to verify it. */
export async function submitResult(user: SessionUser, id: string, input: ResultInput) {
  if (input.winnerSide !== 'A' && input.winnerSide !== 'B') throw new HttpError(400, 'Pick the winning side.')
  const winnerSide = input.winnerSide
  const scoreA = score(input.scoreA)
  const scoreB = score(input.scoreB)
  const note = cleanText(input.note, 500)
  const ref = matches().doc(cleanId(id))
  let recorded = false

  const match = await mutate(id, (m, tx) => {
    const me = m.members.find((x) => x.id === user.id && x.state === 'admitted')
    if (!me) throw new HttpError(403, 'Only players in this match can submit the result.')
    if (m.status !== 'live' && m.status !== 'complete') throw new HttpError(409, 'The match has not started yet.')
    if (m.resultStatus === 'verified') throw new HttpError(409, 'This result has already been verified by an admin.')
    tx.set(ref.collection('reports').doc(user.id), {
      userId: user.id,
      name: user.name,
      side: me.side,
      winnerSide,
      scoreA,
      scoreB,
      note,
      submittedAt: new Date(),
    })
    const clearFor = m.members.filter((x) => x.state === 'admitted').map((x) => x.id)
    const answeringAnother = m.resultStatus === 'submitted' && m.resultBy !== null && m.resultBy !== user.id
    if (answeringAnother) {
      // The first submission stays as the match-level result; a later report is kept in `reports` and flagged on disagreement.
      return { update: { resultConflict: m.resultConflict || m.winnerSide !== winnerSide }, clearFor }
    }
    recorded = true
    return {
      update: {
        status: 'complete',
        resultStatus: 'submitted',
        winnerSide,
        scoreA,
        scoreB,
        resultNote: note,
        resultBy: user.id,
        resultConflict: m.resultStatus === 'submitted' ? m.resultConflict : false,
        completedAt: new Date(),
      },
      clearFor,
    }
  })

  // Match history is written once, when an admin verifies the result (see reviewResult).
  const admins = await adminRecipientIds()
  await createNotifications(
    admins.map((userId) => ({
      userId,
      type: 'system' as const,
      title: 'Match result awaiting review',
      message: `${user.name} submitted a result${match.game ? ` for ${match.game}` : ''}. Verify and finalize it.`,
      link: '/admin/results',
    })),
  )
  return match
}

export type ResultReport = { userId: string; name: string; side: 'A' | 'B' | null; winnerSide: 'A' | 'B'; scoreA: number | null; scoreB: number | null; note: string; submittedAt: string }
export type PendingResult = { match: AutoMatch; scoreA: number | null; scoreB: number | null; note: string; reports: ResultReport[] }

export async function listResultsForReview(status: 'submitted' | 'verified' | 'rejected' = 'submitted', limit = 50): Promise<PendingResult[]> {
  if (!isStoreConfigured()) return []
  const snap = await matches().where('resultStatus', '==', status).limit(limit).get()
  const out: PendingResult[] = []
  for (const doc of snap.docs) {
    const d = doc.data()
    const reportsSnap = await doc.ref.collection('reports').get()
    out.push({
      match: autoMatchFromDoc(doc.id, d),
      scoreA: typeof d.scoreA === 'number' ? d.scoreA : null,
      scoreB: typeof d.scoreB === 'number' ? d.scoreB : null,
      note: String(d.resultNote ?? ''),
      reports: reportsSnap.docs.map((r) => {
        const x = r.data()
        return {
          userId: String(x.userId),
          name: String(x.name ?? ''),
          side: x.side === 'A' || x.side === 'B' ? x.side : null,
          winnerSide: x.winnerSide === 'B' ? 'B' : 'A',
          scoreA: typeof x.scoreA === 'number' ? x.scoreA : null,
          scoreB: typeof x.scoreB === 'number' ? x.scoreB : null,
          note: String(x.note ?? ''),
          submittedAt: x.submittedAt?.toDate?.().toISOString() ?? '',
        }
      }),
    })
  }
  return out.sort((a, b) => b.match.createdAt.localeCompare(a.match.createdAt))
}

/**
 * Admin verifies (optionally correcting the winner) or rejects a submitted result. Verified results award SR to the
 * winning side and BR to everyone; each credit uses a per-match key, so a repeat can never double-pay.
 */
export async function reviewResult(admin: SessionUser, id: string, decision: unknown, winnerOverride: unknown, reviewNote: unknown) {
  if (!isAdmin(admin)) throw new HttpError(403, 'Admin access required.')
  if (decision !== 'verify' && decision !== 'reject') throw new HttpError(400, 'Choose verify or reject.')
  const note = cleanText(reviewNote, 500)
  const ref = matches().doc(cleanId(id))
  // A ticket locked in stone awards its own SR (+100 win / +25 loss) when it settles, so the lobby must not also credit SR.
  const ticketAwardsSr = await isMatchTicketLocked(cleanId(id))

  const outcome = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) throw new HttpError(404, 'Match not found.')
    const match = autoMatchFromDoc(snap.id, snap.data() ?? {})
    if (match.resultStatus !== 'submitted') throw new HttpError(409, 'There is no pending result for this match.')
    const explicitWinner = winnerOverride === 'A' || winnerOverride === 'B' ? winnerOverride : null
    if (decision === 'verify' && match.resultConflict && !explicitWinner) {
      throw new HttpError(400, 'Players reported different winners. Pick the winning side explicitly to verify.')
    }
    const winner = explicitWinner ?? match.winnerSide
    const players = match.members.filter((m) => m.state === 'admitted')
    const notify: NewNotification[] = []

    if (decision === 'reject') {
      tx.update(ref, { resultStatus: 'rejected', reviewedBy: admin.id, reviewedAt: new Date(), reviewNote: note })
      for (const p of players) {
        notify.push({ userId: p.id, type: 'match_status', title: 'Result needs another look', message: note || 'An admin rejected the submitted result. Please resubmit it.', link: lobbyLink(match.id) })
      }
      return { match, notify, winner }
    }

    if (!winner) throw new HttpError(400, 'Pick the winning side to verify.')
    const sr = srPointsFor('match')
    for (const p of players) {
      if (p.side === winner && !ticketAwardsSr) creditPointsInTx(tx, p.id, { key: `auto:${match.id}:sr`, type: 'sr', points: sr, label: `Match win · ${match.game || 'Lobby match'}` })
      creditPointsInTx(tx, p.id, { key: `auto:${match.id}:br`, type: 'br', points: BR_PARTICIPATION, label: `Bragging rights · ${match.game || 'Lobby match'}` })
      notify.push({
        userId: p.id,
        type: 'rating',
        title: p.side === winner ? 'Win verified' : 'Result verified',
        message: ticketAwardsSr
          ? p.side === winner
            ? `Ticket settled: +${SR_WIN_AWARD} SR, your CB payout and +${BR_PARTICIPATION} BR awarded.`
            : `Ticket settled: +25 SR and +${BR_PARTICIPATION} BR awarded for playing.`
          : p.side === winner
            ? `+${sr} SR and +${BR_PARTICIPATION} BR awarded.`
            : `+${BR_PARTICIPATION} BR awarded for playing.`,
        link: null,
      })
    }
    tx.update(ref, { resultStatus: 'verified', winnerSide: winner, reviewedBy: admin.id, reviewedAt: new Date(), reviewNote: note })
    const stored = snap.data() ?? {}
    return {
      match,
      notify,
      winner,
      scoreA: typeof stored.scoreA === 'number' ? stored.scoreA : null,
      scoreB: typeof stored.scoreB === 'number' ? stored.scoreB : null,
    }
  })

  await createNotifications(outcome.notify)
  if (decision === 'verify' && outcome.winner) {
    const winner = outcome.match.members.find((m) => m.side === outcome.winner && m.state === 'admitted')
    if (winner) {
      await settleMatchTicket(id, winner.id).catch((error) => console.error('[lobby] ticket settle failed', error))
    }
    await recordLobbyResultHistory({
      matchId: outcome.match.id,
      gameTitle: outcome.match.game,
      winnerSide: outcome.winner,
      scoreA: ('scoreA' in outcome ? outcome.scoreA : null) ?? null,
      scoreB: ('scoreB' in outcome ? outcome.scoreB : null) ?? null,
      members: outcome.match.members,
      srDelta: ticketAwardsSr ? SR_WIN_AWARD : srPointsFor('match'),
      brDelta: BR_PARTICIPATION,
    }).catch((error) => console.error('[lobby] history verify record failed', error))
  }
  await logAudit(admin, `result.${decision}`, { matchId: id, winnerSide: outcome.winner, note })
  return outcome.match
}
