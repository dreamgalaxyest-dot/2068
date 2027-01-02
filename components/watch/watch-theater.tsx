'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Clapperboard, Coins, ExternalLink, Heart, Link2, MonitorPlay, Radio, Smartphone, Users } from 'lucide-react'
import { StreamEmbed } from '@/components/stream-embed'
import { VastPreroll } from '@/components/watch/vast-preroll'
import { CoinArt, WatchChat } from '@/components/watch/watch-chat'
import { PLATFORM_LABELS, parseBroadcastSource, sourceHref, type StreamSource } from '@/lib/stream-embed'
import { cn } from '@/lib/utils'

export type WatchPlatform = 'twitch' | 'kick'

function sourceFor(platform: WatchPlatform, channel: string): StreamSource | null {
  const parsed = parseBroadcastSource(platform, channel)
  return 'source' in parsed ? parsed.source : null
}

/**
 * Theater watch page: low-latency Twitch/Kick player, up to 4-player squad co-streaming,
 * chat in its own column (never over the video controls), and the CloutBucks sidebar.
 */
export function WatchTheater({
  channel,
  platform,
  squad,
}: {
  channel: string
  platform: WatchPlatform
  squad: string[]
}) {
  const main = sourceFor(platform, channel)
  const coStreams = squad
    .map((name) => ({ name, source: sourceFor(platform, name) }))
    .filter((s): s is { name: string; source: StreamSource } => Boolean(s.source))
    .slice(0, 3)
  const [clipNote, setClipNote] = useState<string | null>(null)
  const label = PLATFORM_LABELS[platform]
  const href = main ? sourceHref(main) : `https://www.${platform}.com/${encodeURIComponent(channel)}`
  const roomId = `watch-${platform}-${channel}`.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 80)

  async function clipLast30s() {
    const clipLink = `${href}?t=30s`
    try {
      await navigator.clipboard.writeText(clipLink)
      setClipNote(`Copied a link to the last 30 seconds. Use the Clip button in the ${label} player controls to save the clip.`)
    } catch {
      setClipNote(`Open the ${label} player controls and press Clip to save the last 30 seconds.`)
    }
    window.open(href, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-4">
        {main ? (
          <div className="flex flex-col gap-2">
            <VastPreroll>
              <StreamEmbed source={main} title={`${channel} live on ${label}`} />
            </VastPreroll>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Radio className="size-3.5" aria-hidden />
                Low-latency {label} player
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={clipLast30s}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20"
                >
                  <Clapperboard className="size-3.5" aria-hidden />
                  Clip Last 30s
                </button>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  Open on {label}
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </div>
            </div>
            {clipNote ? (
              <p role="status" className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
                {clipNote}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-border bg-secondary/30 p-6 text-center text-sm text-muted-foreground">
            That channel name is not a valid {label} channel. Check the link and try again.
          </div>
        )}

        {coStreams.length > 0 ? (
          <section aria-label="Squad co-streams" className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Users className="size-4 text-primary" aria-hidden />
              Squad co-stream · {coStreams.length + 1} of 4 slots
            </h2>
            <div className={cn('grid gap-3', coStreams.length === 1 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
              {coStreams.map(({ name, source }) => (
                <div key={name} className="flex flex-col gap-1.5">
                  <StreamEmbed source={source} title={`${name} co-stream on ${label}`} autoplay={false} />
                  <Link
                    href={`/watch/${encodeURIComponent(name)}?platform=${platform}`}
                    className="truncate text-xs font-medium text-accent hover:underline"
                  >
                    /watch/{name}
                  </Link>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-label="Stream from DG" className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: MonitorPlay, title: 'Browser Screen Share', body: 'Share your screen or game straight from the browser.' },
            { icon: Smartphone, title: 'Mobile Stream', body: 'Go live from your phone on Twitch or Kick and link it to DG.' },
            { icon: Radio, title: 'OBS RTMP', body: 'Stream to your Twitch/Kick channel with OBS. DG picks it up here.' },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-xl border border-border bg-card/70 p-3">
              <Icon className="mb-2 size-4 text-accent" aria-hidden />
              <p className="text-xs font-semibold">{title}</p>
              <p className="mt-1 text-xs text-pretty text-muted-foreground">{body}</p>
            </div>
          ))}
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Past streams become auto-VODs on {label}.{' '}
            <Link href="/go-live" className="font-medium text-accent hover:underline">
              Open Go Live Studio
            </Link>{' '}
            to connect your channel.
          </p>
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <section aria-label="CloutBucks and creator support" className="glass-card rounded-2xl border border-gold/30 bg-card p-4">
          <div className="flex items-start gap-3">
            <CoinArt />
            <div className="min-w-0">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Coins className="size-4 text-gold" aria-hidden />
                CloutBucks Status Wager
              </h2>
              <p className="mt-1 text-xs text-pretty text-muted-foreground">
                CloutBucks are 100% free to earn through watching, chat, streaks and clips. Wager them on live matches for
                status and rank only — no cash value, and they cannot be bought or cashed out.
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/wallet"
              className="inline-flex items-center gap-1.5 rounded-lg border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold hover:bg-gold/20"
            >
              <Coins className="size-3.5" aria-hidden />
              Wager status
            </Link>
            <Link
              href="/partners"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-secondary"
            >
              <Heart className="size-3.5 text-primary" aria-hidden />
              Creator support
            </Link>
            <Link
              href={`/watch/${encodeURIComponent(channel)}?platform=${platform}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-secondary"
            >
              <Link2 className="size-3.5" aria-hidden />
              Share
            </Link>
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Creator tips, subs and match backing run through Stripe Connect with a 90/10 partner split (70/30 standard).
          </p>
        </section>

        <WatchChat roomId={roomId} channel={channel} />
      </div>
    </div>
  )
}
