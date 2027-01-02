import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { WatchTheater } from '@/components/watch/watch-theater'
import { PLATFORM_LABELS } from '@/lib/stream-embed'
import { resolveWatchTarget } from '@/lib/watch'

type Props = {
  params: Promise<{ username: string }>
  searchParams: Promise<{ platform?: string; squad?: string }>
}

function decodeParam(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ username }, query] = await Promise.all([params, searchParams])
  const decoded = decodeParam(username)
  if (!decoded) return { title: 'Watch · DGE Theater' }
  const target = await resolveWatchTarget(decoded, query.platform)
  if (!target) return { title: `Watch ${decoded} · DGE Theater` }
  const who = target.displayName ? `${target.displayName} (@${target.dgeHandle ?? decoded})` : target.channel
  return { title: `Watch ${who} on ${PLATFORM_LABELS[target.platform]} · DGE Theater` }
}

export default async function WatchPage({ params, searchParams }: Props) {
  const [{ username }, query] = await Promise.all([params, searchParams])
  const decoded = decodeParam(username)
  if (!decoded) notFound()
  const target = await resolveWatchTarget(decoded, query.platform)
  if (!target) notFound()

  const { platform, channel, dgeHandle, displayName } = target

  // Squad members can be DGE usernames or plain channel names; keep those on the same platform.
  const squadNames = (query.squad ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  const resolvedSquad = await Promise.all(squadNames.map((name) => resolveWatchTarget(name, platform)))
  const squad = resolvedSquad
    .filter((t): t is NonNullable<typeof t> => Boolean(t) && t!.platform === platform)
    .map((t) => t.channel)
    .filter((name) => name.toLowerCase() !== channel.toLowerCase())
    .slice(0, 3)

  const label = PLATFORM_LABELS[platform]
  const title = displayName && dgeHandle ? displayName : channel

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-display text-xs font-semibold tracking-[0.25em] text-accent uppercase">
            {label} Theater
          </p>
          <h1 className="mt-1 text-2xl font-bold text-balance md:text-3xl">Watch {title}</h1>
          {dgeHandle ? (
            <p className="mt-1 text-sm text-muted-foreground">
              DGE player{' '}
              <Link href={`/profile/${encodeURIComponent(dgeHandle)}`} className="font-medium text-accent hover:underline">
                @{dgeHandle}
              </Link>{' '}
              · streaming on {label} as{' '}
              <a href={`https://${platform}.com/${encodeURIComponent(channel)}`} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">
                {channel}
              </a>
            </p>
          ) : (
            <p className="mt-1 max-w-2xl text-sm text-pretty text-muted-foreground">
              Low-latency live player, squad co-streams and DG live chat with CloutBucks status wagers.
            </p>
          )}
        </div>
      </header>
      <WatchTheater channel={channel} platform={platform} squad={squad} />
    </div>
  )
}
