import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader } from '@/components/panel'
import { LiveChannelCard } from '@/components/browse/live-channel-card'
import { LobbyCard } from '@/components/browse/lobby-card'
import { getLiveChannels, getLobbies, isCategoryId } from '@/lib/browse'
import { CATEGORIES } from '@/lib/game-catalog'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Browse',
  description: 'Find live channels and open match lobbies by game, open slots and backing limits.',
}
export const dynamic = 'force-dynamic'

type SearchParams = Promise<{ category?: string; open?: string }>

function filterHref(category: string | undefined, open: boolean) {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (open) params.set('open', '1')
  const query = params.toString()
  return query ? `/browse?${query}` : '/browse'
}

const chipClass = (active: boolean) =>
  cn(
    'inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
    active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
  )

export default async function BrowsePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const category = isCategoryId(params.category) ? params.category : undefined
  const openOnly = params.open === '1'

  const [channels, allLobbies] = await Promise.all([getLiveChannels(), getLobbies()])
  const lobbies = allLobbies.filter((l) => (!category || l.category === category) && (!openOnly || (l.openSlots > 0 && l.status !== 'live')))

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8">
      <PageHeader
        eyebrow="Discover"
        title="Browse"
        description="Watch a channel that is live right now, or jump into a lobby. Every lobby shows its open slots and the backing range its host chose."
      />

      <nav aria-label="Filter by game category" className="flex flex-wrap items-center gap-2">
        <Link href={filterHref(undefined, openOnly)} className={chipClass(!category)} aria-current={!category ? 'page' : undefined}>
          All games
        </Link>
        {CATEGORIES.map((c) => (
          <Link key={c.id} href={filterHref(c.id, openOnly)} className={chipClass(category === c.id)} aria-current={category === c.id ? 'page' : undefined}>
            {c.label}
          </Link>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
        <Link href={filterHref(category, !openOnly)} className={chipClass(openOnly)} aria-pressed={openOnly}>
          Open slots only
        </Link>
      </nav>

      <section aria-labelledby="live-channels" className="flex flex-col gap-4">
        <h2 id="live-channels" className="text-lg font-semibold">
          Live channels
        </h2>
        {channels.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            Nobody is live right now. <Link href="/go-live" className="font-medium text-foreground underline underline-offset-4">Go live</Link> and you will show up here.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {channels.map((channel) => (
              <li key={channel.userId}>
                <LiveChannelCard channel={channel} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="match-lobbies" className="flex flex-col gap-4">
        <h2 id="match-lobbies" className="text-lg font-semibold">
          Match lobbies
        </h2>
        {lobbies.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            No lobbies match these filters. <Link href="/crowdfund" className="font-medium text-foreground underline underline-offset-4">Host one</Link> and set your own player count and backing limits.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {lobbies.map((lobby) => (
              <li key={lobby.id}>
                <LobbyCard lobby={lobby} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
