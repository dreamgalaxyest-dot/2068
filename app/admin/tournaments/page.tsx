import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Trophy } from 'lucide-react'
import { PlatformTournamentControls } from '@/components/admin/platform-tournament-controls'
import { PlatformTournamentForm } from '@/components/admin/platform-tournament-form'
import { EmptyState, PageHeader, Panel, StatusPill } from '@/components/panel'
import { listEntrants, listPlatformEvents } from '@/lib/platform-tournaments'
import { hasStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Platform tournaments' }
export const dynamic = 'force-dynamic'

export default async function AdminTournamentsPage() {
  const user = await getSessionUser()
  if (!user) redirect('/admin/sign-in?next=/admin/tournaments')
  if (!(await hasStaffRole(user, 'super'))) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title="Super admin access required" description="Only super admins can create platform tournaments." />
      </div>
    )
  }

  const events = await listPlatformEvents()
  const withEntrants = await Promise.all(
    events.map(async (event) => ({ event, entrants: await listEntrants(event.id).catch(() => []) })),
  )

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Admin"
        title="Platform tournaments"
        description="Create tournaments for everyone else. Nobody hosts them: players register, the bracket is seeded at random and the event goes live as soon as it fills."
      />
      <Panel title="Create a tournament">
        <PlatformTournamentForm />
      </Panel>
      <Panel title="Platform tournaments" description="Start one early with the players registered so far, or cancel it before it begins.">
        {withEntrants.length === 0 ? (
          <EmptyState icon={Trophy} title="Nothing yet" description="Tournaments you create appear here." />
        ) : (
          <ul className="flex flex-col gap-3">
            {withEntrants.map(({ event, entrants }) => {
              const canStart =
                (event.status === 'registering' || event.status === 'upcoming') && [2, 4, 8, 16].includes(entrants.length)
              const open = event.status === 'registering' || event.status === 'upcoming'
              return (
                <li
                  key={event.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/40 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <StatusPill status={event.status} />
                      <span className="text-xs text-muted-foreground">
                        {event.game} · {event.format}
                      </span>
                    </div>
                    <h3 className="mt-2 font-semibold">
                      <Link href={`/tournaments?event=${event.id}#bracket`} className="hover:underline">
                        {event.name}
                      </Link>
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {entrants.length} of {event.maxPlayers} registered
                      {event.prize ? ` · Prize ${event.prize}` : ''}
                    </p>
                  </div>
                  {open ? <PlatformTournamentControls eventId={event.id} canStart={canStart} /> : null}
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}
