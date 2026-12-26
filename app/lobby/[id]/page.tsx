import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { EmptyState, PageHeader } from '@/components/panel'
import DGMatchTicket from '@/components/matches/DGMatchTicket'
import { LobbyLive } from '@/components/lobby-live'
import { getAutoMatchFor } from '@/lib/queue'
import { getMatchTicket } from '@/lib/social/match-tickets'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Match lobby' }
export const dynamic = 'force-dynamic'

export default async function LobbyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user) redirect(`/sign-in?next=/lobby/${id}`)
  const match = await getAutoMatchFor(user.id, id).catch(() => null)
  if (!match) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title="Lobby not found" description="This match was removed or you are not a player in it." />
      </div>
    )
  }
  const ticket = await getMatchTicket(id).catch(() => null)
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader eyebrow="Matchmaking" title="Match lobby" description="You have been paired. This screen updates live when the match starts or an admin changes it." />
      {ticket ? (
        <section aria-labelledby="match-ticket-heading" className="flex flex-col gap-2">
          <h2 id="match-ticket-heading" className="font-display text-lg font-semibold">
            Match ticket
          </h2>
          <DGMatchTicket ticket={ticket} viewerUserId={user.id} />
        </section>
      ) : null}
      <LobbyLive initial={match} viewerId={user.id} />
    </div>
  )
}
