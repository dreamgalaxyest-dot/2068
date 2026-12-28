'use client'

import { useSyncExternalStore } from 'react'
import { ExternalLink } from 'lucide-react'
import { StreamEmbed } from '@/components/stream-embed'
import { PSEUDO_FULLSCREEN_CLASS, useFullscreen } from '@/hooks/use-fullscreen'
import { cn } from '@/lib/utils'
import { ArenaBadges, CosmicArena, type ArenaHudData } from './cosmic-arena'
import { LiveChatPanel } from './live-chat-panel'
import { PLATFORM_LABELS, type StreamSource } from '@/lib/stream-embed'

const EMBEDDABLE = new Set(['twitch', 'youtube', 'kick'])
const noopSubscribe = () => () => {}
const readHostname = () => window.location.hostname

const PARENTS = ['dreamgalaxyest.com', 'www.dreamgalaxyest.com']

/** Twitch only renders for hostnames listed as `parent`; the current host is added so previews work too. */
function twitchGamePlayerUrl(channel: string, host: string) {
  const parents = Array.from(new Set([...PARENTS, host].filter(Boolean)))
  return `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&${parents
    .map((p) => `parent=${encodeURIComponent(p)}`)
    .join('&')}&muted=false`
}

function GameSharePlayer({ channel }: { channel: string }) {
  const host = useSyncExternalStore(noopSubscribe, readHostname, () => '')
  if (!host) return <div className="size-full bg-black" />
  return (
    <iframe
      src={twitchGamePlayerUrl(channel, host)}
      title={`${channel} gameplay on Twitch`}
      allow="autoplay; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="size-full border-0 bg-black"
    />
  )
}

/**
 * A stream hosted on another platform, watched inside DG's cosmic broadcast frame next to DG's own live chat.
 * Go Live Game Share (`gameShare`) plays the broadcaster's Twitch gameplay at full frame.
 */
export function ExternalLiveView({
  streamKey,
  source,
  href,
  signedIn,
  live,
  gameShare,
  hud,
}: {
  streamKey: string
  source: StreamSource
  href: string
  signedIn: boolean
  live: boolean
  gameShare: boolean
  hud: ArenaHudData
}) {
  const label = PLATFORM_LABELS[source.platform]
  const useGamePlayer = gameShare && source.platform === 'twitch' && source.kind === 'channel'
  const fullscreen = useFullscreen<HTMLDivElement>()
  const theater = fullscreen.active
  return (
    <div
      ref={fullscreen.ref}
      className={cn(
        'grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]',
        theater && 'h-dvh w-screen gap-0 bg-[#040712] lg:grid-cols-[minmax(0,1fr)_20rem]',
        fullscreen.pseudo && PSEUDO_FULLSCREEN_CLASS,
      )}
    >
      <div className={cn('flex min-w-0 flex-col gap-3', theater && 'h-full min-h-0')}>
        <div className={cn('flex flex-col overflow-hidden rounded-2xl border border-[#22d3ee]/20', theater && 'min-h-0 flex-1 rounded-none border-0')}>
          <CosmicArena
            data={{ ...hud, live, modeLabel: gameShare ? 'Game Share' : 'Linked' }}
            fullscreen={{ active: fullscreen.active, onToggle: fullscreen.toggle }}
          >
            {useGamePlayer ? (
              <GameSharePlayer channel={source.externalId} />
            ) : EMBEDDABLE.has(source.platform) ? (
              <div className="flex size-full items-center bg-black">
                <div className="w-full">
                  <StreamEmbed source={source} title={`${source.externalId} live`} />
                </div>
              </div>
            ) : (
              <div className="flex size-full min-h-[24rem] flex-col items-center justify-center gap-3 bg-black p-6 text-center">
                <p className="text-pretty text-sm text-zinc-300">
                  {label} streams play on {label}. Open it in a new tab and keep the DG chat here.
                </p>
              </div>
            )}
          </CosmicArena>
        </div>
        <div className={cn('flex flex-wrap items-center justify-between gap-2 text-sm', theater && 'hidden')}>
          <div className="flex flex-wrap items-center gap-3">
            <span className={live ? 'font-semibold text-primary' : 'text-muted-foreground'}>
              {live ? `Live on ${label}` : 'This stream has ended.'}
            </span>
            <ArenaBadges className="md:hidden" />
          </div>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Open on {label}
            <ExternalLink className="size-4" aria-hidden />
          </a>
        </div>
      </div>
      <div className={cn(theater && 'hidden self-end bg-background p-2 lg:block')}>
        <LiveChatPanel roomId={streamKey} signedIn={signedIn} />
      </div>
    </div>
  )
}
