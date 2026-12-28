import { pool } from '@/lib/db'
import { newStreamKey } from '@/lib/arena/stream-urls'
import { resolveBroadcastSource } from '@/lib/broadcast'
import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireCompetitiveUser, respond } from '@/lib/fintech/http'
import { sourceHref } from '@/lib/stream-embed'

export const dynamic = 'force-dynamic'

/**
 * Go Live Studio external sources: announces a Twitch, YouTube or Kick channel/live link.
 * Only a validated platform + channel/video id is stored as its canonical URL, so viewers never load an
 * arbitrary address. Viewers watch it at /live/<streamKey> next to DG live chat.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await readJson(request)
    const platform = typeof body.platform === 'string' ? body.platform : ''
    const raw =
      typeof body.channel === 'string' ? body.channel : typeof body.url === 'string' ? body.url : typeof body.handle === 'string' ? body.handle : ''
    const { source } = await resolveBroadcastSource(platform, raw)

    const streamKey = newStreamKey()
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query(
        `update live_streams set status = 'ended', ended_at = now()
         where broadcaster_id = $1 and match_id is null and status in ('idle', 'live')`,
        [user.id],
      )
      // Reuses the existing stream_key column; the key doubles as the public room id.
      await client.query(
        `insert into live_streams
           (broadcaster_id, stream_key, publish_token_hash, status, flv_playback_url, hls_playback_url, started_at,
            capture_source, stream_mode, external_stream_url)
         values ($1, $2, '', 'live', '', '', now(), $3, 'external', $4)`,
        [user.id, streamKey, source.platform, sourceHref(source)],
      )
      await client.query('commit')
    } catch (error) {
      await client.query('rollback').catch(() => {})
      console.error('[live] external stream announce failed', error)
      throw new FintechError(500, 'Could not start your broadcast right now. Try again shortly.', 'stream_announce_failed')
    } finally {
      client.release()
    }
    return { streamKey, href: `/live/${streamKey}`, platform: source.platform }
  })
}

export async function DELETE() {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    await pool.query(
      `update live_streams set status = 'ended', ended_at = now()
       where broadcaster_id = $1 and stream_mode in ('external', 'game_share') and status in ('idle', 'live')`,
      [user.id],
    )
    return { ended: true }
  })
}
