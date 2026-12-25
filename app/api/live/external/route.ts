import { pool } from '@/lib/db'
import { newStreamKey } from '@/lib/arena/stream-urls'
import { FintechError } from '@/lib/fintech/errors'
import { readJson, requireCompetitiveUser, respond } from '@/lib/fintech/http'
import { parseTwitchChannel, sourceHref } from '@/lib/stream-embed'

export const dynamic = 'force-dynamic'

/**
 * Go Live Game Share: announces the broadcaster's Twitch channel (mobile Stream Games, console, or OBS).
 * Only a validated Twitch channel is stored as its canonical URL, so viewers never load an arbitrary address.
 */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await readJson(request)
    const raw = typeof body.channel === 'string' ? body.channel : typeof body.url === 'string' ? body.url : ''
    const parsed = parseTwitchChannel(raw)
    if ('error' in parsed) throw new FintechError(400, parsed.error, 'invalid_stream_url')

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
         values ($1, $2, '', 'live', '', '', now(), 'twitch_game_share', 'game_share', $3)`,
        [user.id, streamKey, sourceHref(parsed.source)],
      )
      await client.query('commit')
    } catch (error) {
      await client.query('rollback').catch(() => {})
      throw error
    } finally {
      client.release()
    }
    return { streamKey, href: `/live/${streamKey}` }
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
