import { ExternalLink } from 'lucide-react'
import { StreamEmbed } from '@/components/stream-embed'
import { LiveChatPanel } from './live-chat-panel'
import { PLATFORM_LABELS, type StreamSource } from '@/lib/stream-embed'

const EMBEDDABLE = new Set(['twitch', 'youtube'])

/** A stream hosted on another platform, watched inside DG next to DG's own live chat. */
export function ExternalLiveView({
  streamKey,
  source,
  href,
  signedIn,
  live,
}: {
  streamKey: string
  source: StreamSource
  href: string
  signedIn: boolean
  live: boolean
}) {
  const label = PLATFORM_LABELS[source.platform]
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-3">
        {EMBEDDABLE.has(source.platform) ? (
          <StreamEmbed source={source} title={`${source.externalId} live`} />
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-6 text-center">
            <p className="text-pretty text-sm text-muted-foreground">
              {label} streams play on {label}. Open it in a new tab and keep the DG chat here.
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className={live ? 'font-semibold text-primary' : 'text-muted-foreground'}>
            {live ? `Live on ${label}` : 'This stream has ended.'}
          </span>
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
      <LiveChatPanel roomId={streamKey} signedIn={signedIn} />
    </div>
  )
}
