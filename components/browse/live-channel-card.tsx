import Link from 'next/link'
import type { LiveChannel } from '@/lib/browse'

export function LiveChannelCard({ channel }: { channel: LiveChannel }) {
  return (
    <Link
      href={channel.href}
      className="group flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/15 px-2.5 py-0.5 text-xs font-medium text-destructive">
        <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
        Live
      </span>
      <div className="min-w-0">
        <p className="truncate text-base font-semibold">{channel.name}</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {channel.viewers} {channel.viewers === 1 ? 'viewer' : 'viewers'}
        </p>
      </div>
    </Link>
  )
}
