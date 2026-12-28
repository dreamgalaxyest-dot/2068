import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '@/lib/db'
import { arenaMatches, arenaMatchParticipants, liveStreams } from '@/lib/db/schema'
import {
  hashPublishToken,
  ingestUrls,
  isStreamingConfigured,
  newPublishToken,
  newStreamKey,
  playbackUrls,
  publishTokenMatches,
} from '@/lib/arena/stream-urls'
import type { Db } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'
import { ensureProfile, type ArenaUser } from '@/lib/fintech/profiles'

const STREAM_KEY = /^[A-Za-z0-9_-]{16,64}$/

function sessionPayload(stream: typeof liveStreams.$inferSelect, publishToken: string) {
  const playback = playbackUrls(stream.streamKey)
  return {
    streamKey: stream.streamKey,
    matchId: stream.matchId,
    status: stream.status,
    ingest: ingestUrls(stream.streamKey, publishToken),
    playback: { flv: playback.flv ?? stream.flvPlaybackUrl, hls: playback.hls ?? stream.hlsPlaybackUrl },
  }
}

/**
 * Creates (or re-arms) the caller's Go Live session. Every call issues a fresh publish token and invalidates
 * the previous one, so a leaked ingest URL stops working as soon as the broadcaster opens the studio again.
 */
export async function createStreamSession(user: ArenaUser, input: { matchId?: unknown }, opts: { admin?: boolean } = {}, database: Db = db) {
  if (!isStreamingConfigured()) {
    throw new FintechError(
      503,
      'Native Go Live uses built-in WebRTC and needs no media server. Media server ingest is not configured for this deployment.',
      'streaming_unconfigured',
    )
  }
  await ensureProfile(user, database)
  const publishToken = newPublishToken()
  const tokenHash = hashPublishToken(publishToken)

  return database.transaction(async (tx) => {
    let streamKey: string
    let matchId: string | null = null
    if (input.matchId !== undefined && input.matchId !== null) {
      if (typeof input.matchId !== 'string') throw new FintechError(400, 'Invalid matchId.', 'invalid_input')
      const [match] = await tx.select().from(arenaMatches).where(eq(arenaMatches.id, input.matchId)).for('update').limit(1)
      if (!match) throw new FintechError(404, 'Match not found.', 'match_not_found')
      if (match.status !== 'open' && match.status !== 'live') throw new FintechError(409, 'This match is not accepting a stream.', 'match_closed')
      const [participant] = await tx
        .select()
        .from(arenaMatchParticipants)
        .where(and(eq(arenaMatchParticipants.matchId, match.id), eq(arenaMatchParticipants.userId, user.id)))
        .limit(1)
      if (!participant && !opts.admin) throw new FintechError(403, 'Only match participants can broadcast it.', 'not_participant')
      streamKey = match.streamKey
      matchId = match.id
    } else {
      const [existing] = await tx
        .select()
        .from(liveStreams)
        .where(and(eq(liveStreams.broadcasterId, user.id), isNull(liveStreams.matchId), inArray(liveStreams.status, ['idle', 'live'])))
        .limit(1)
      streamKey = existing?.streamKey ?? newStreamKey()
    }

    const urls = playbackUrls(streamKey)
    const [existing] = await tx.select().from(liveStreams).where(eq(liveStreams.streamKey, streamKey)).for('update').limit(1)
    if (existing?.status === 'live' && existing.broadcasterId !== user.id) {
      throw new FintechError(409, 'Another broadcaster is already live on this match.', 'stream_busy')
    }
    const [stream] = existing
      ? await tx
          .update(liveStreams)
          .set({ broadcasterId: user.id, publishTokenHash: tokenHash, status: existing.status === 'live' ? 'live' : 'idle', endedAt: null })
          .where(eq(liveStreams.id, existing.id))
          .returning()
      : await tx
          .insert(liveStreams)
          .values({
            matchId,
            broadcasterId: user.id,
            streamKey,
            publishTokenHash: tokenHash,
            flvPlaybackUrl: urls.flv ?? '',
            hlsPlaybackUrl: urls.hls ?? '',
          })
          .returning()
    return sessionPayload(stream, publishToken)
  })
}

export async function getStreamStatus(streamKey: string, database: Db = db) {
  if (!STREAM_KEY.test(streamKey)) return null
  const [stream] = await database.select().from(liveStreams).where(eq(liveStreams.streamKey, streamKey)).limit(1)
  if (!stream) return null
  const urls = playbackUrls(stream.streamKey)
  return {
    streamKey: stream.streamKey,
    matchId: stream.matchId,
    status: stream.status,
    isLive: stream.status === 'live',
    startedAt: stream.startedAt,
    playback: { flv: urls.flv ?? stream.flvPlaybackUrl, hls: urls.hls ?? stream.hlsPlaybackUrl },
  }
}

export type MediaServerEvent = {
  /** SRS: on_publish / on_unpublish. MediaMTX external auth: publish / read / playback / api. */
  action?: unknown
  /** MediaMTX runOnReady / runOnNotReady hooks. */
  event?: unknown
  /** MediaMTX path, e.g. "live/<key>". */
  path?: unknown
  /** SRS stream name. */
  stream?: unknown
  /** SRS publish parameters, e.g. "?token=...". */
  param?: unknown
  /** MediaMTX raw query string. */
  query?: unknown
  password?: unknown
  token?: unknown
}

const asString = (value: unknown) => (typeof value === 'string' ? value : '')

function streamKeyOf(event: MediaServerEvent): string | null {
  const raw = asString(event.stream) || asString(event.path).split('/').filter(Boolean).pop() || ''
  return STREAM_KEY.test(raw) ? raw : null
}

function tokenOf(event: MediaServerEvent): string {
  const direct = asString(event.token) || asString(event.password)
  if (direct) return direct
  const query = asString(event.param) || asString(event.query)
  return new URLSearchParams(query.replace(/^\?/, '')).get('token') ?? ''
}

/**
 * Handles media server callbacks for both SRS and MediaMTX and returns whether the action is allowed.
 * `publish`/`on_publish` are authorized against the stream's publish token; ready/unpublish only toggle the
 * live badge. Unknown actions (including MediaMTX api/metrics/pprof) are denied so the hook fails closed.
 */
export async function handleMediaServerEvent(event: MediaServerEvent, database: Db = db): Promise<{ allow: boolean; reason?: string }> {
  const action = asString(event.action) || asString(event.event)
  const key = streamKeyOf(event)

  if (action === 'read' || action === 'playback' || action === 'on_play' || action === 'on_stop') return { allow: true }

  if (!key) return { allow: false, reason: 'invalid_stream' }
  const [stream] = await database.select().from(liveStreams).where(eq(liveStreams.streamKey, key)).limit(1)
  if (!stream) return { allow: false, reason: 'unknown_stream' }

  if (action === 'publish' || action === 'on_publish') {
    if (stream.status === 'ended') return { allow: false, reason: 'stream_ended' }
    const token = tokenOf(event)
    if (!token || !publishTokenMatches(token, stream.publishTokenHash)) return { allow: false, reason: 'bad_token' }
    if (action === 'publish') return { allow: true }
  }

  if (action === 'on_publish' || action === 'ready') {
    if (stream.status === 'ended') return { allow: false, reason: 'stream_ended' }
    await markLive(key, database)
    return { allow: true }
  }

  if (action === 'on_unpublish' || action === 'not_ready') {
    await database
      .update(liveStreams)
      .set({ status: 'idle', endedAt: new Date() })
      .where(and(eq(liveStreams.streamKey, key), eq(liveStreams.status, 'live')))
    return { allow: true }
  }

  return { allow: false, reason: 'unsupported_action' }
}

async function markLive(streamKey: string, database: Db) {
  await database.transaction(async (tx) => {
    const [stream] = await tx
      .update(liveStreams)
      .set({ status: 'live', startedAt: new Date(), endedAt: null })
      .where(and(eq(liveStreams.streamKey, streamKey), inArray(liveStreams.status, ['idle', 'live'])))
      .returning({ matchId: liveStreams.matchId })
    if (stream?.matchId) {
      await tx
        .update(arenaMatches)
        .set({ status: 'live', startedAt: new Date() })
        .where(and(eq(arenaMatches.id, stream.matchId), eq(arenaMatches.status, 'open')))
    }
  })
}
