import type { Metadata } from 'next'
import Link from 'next/link'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { SquadCard } from '@/components/squad-card'
import { SquadCreateForm } from '@/components/squad-create-form'
import { buttonVariants } from '@/components/ui/button'
import { CATEGORIES, getCategory } from '@/lib/game-catalog'
import { MAX_SQUAD_SIZE, countPendingRequests, listMySquads, listSquads } from '@/lib/squads'
import { getSessionUser } from '@/lib/session'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Squads' }
export const dynamic = 'force-dynamic'

export default async function SquadsPage({ searchParams }: { searchParams: Promise<{ category?: string; q?: string }> }) {
  const { category: rawCategory, q: rawQuery } = await searchParams
  const category = getCategory(rawCategory ?? '')?.id
  const query = (rawQuery ?? '').trim().slice(0, 40)
  const user = await getSessionUser().catch(() => null)

  const [squads, mine] = await Promise.all([listSquads(category, 60, query), user ? listMySquads(user.id) : Promise.resolve([])])
  const pending = user ? await countPendingRequests(mine.map((s) => s.id)) : {}

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Teams"
        title="Squads"
        description="Build a cross-platform roster for PlayStation, Xbox and PC players. New members join only when every current teammate accepts."
      />

      {user && mine.length > 0 ? (
        <Panel title="Your squads">
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {mine.map((squad) => (
              <li key={squad.id}>
                <SquadCard squad={squad} pending={pending[squad.id] ?? 0} />
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel
        title="Find a squad"
        action={
          <nav aria-label="Filter squads by category" className="flex flex-wrap gap-1.5">
            <Link
              href="/squads"
              aria-current={!category ? 'page' : undefined}
              className={cn(buttonVariants({ variant: !category ? 'default' : 'outline', size: 'sm' }))}
            >
              All
            </Link>
            {CATEGORIES.map((c) => (
              <Link
                key={c.id}
                href={`/squads?category=${c.id}`}
                aria-current={category === c.id ? 'page' : undefined}
                className={cn(buttonVariants({ variant: category === c.id ? 'default' : 'outline', size: 'sm' }))}
              >
                {c.label}
              </Link>
            ))}
          </nav>
        }
      >
        <form action="/squads" method="get" role="search" className="mb-4 flex gap-2">
          {category ? <input type="hidden" name="category" value={category} /> : null}
          <label htmlFor="squad-search" className="sr-only">
            Search squads by name, tag or gamertag
          </label>
          <input
            id="squad-search"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={40}
            placeholder="Search by squad name, tag or gamertag"
            className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          />
          <button type="submit" className={cn(buttonVariants({ size: 'sm' }), 'h-9 px-4')}>
            Search
          </button>
        </form>
        {squads.length === 0 ? (
          <EmptyState title="No squads found" description={query ? `Nothing matches "${query}".` : 'Start the first one below.'} />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {squads.map((squad) => (
              <li key={squad.id}>
                <SquadCard squad={squad} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Create a squad" description="You become the squad leader and first roster member.">
        {user ? (
          <SquadCreateForm maxSize={MAX_SQUAD_SIZE} />
        ) : (
          <Link href="/sign-in?next=/squads" className={cn(buttonVariants({ size: 'lg' }), 'w-fit px-5')}>
            Sign in to create a squad
          </Link>
        )}
      </Panel>
    </div>
  )
}
