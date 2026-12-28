import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { EmptyState, PageHeader } from '@/components/panel'
import DGMatchTicket from '@/components/matches/DGMatchTicket'
import { LobbyLive } from '@/components/lobby-live'
import { getLobbyMatch } from '@/lib/lobby'
import { lobbyTitle } from '@/lib/match-page'
import { getMatchTicket } from '@/lib/social/match-tickets'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Match lobby' }
export const dynamic = 'force-dynamic'

export default async function LobbyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user) redirect(`/sign-in?next=/lobby/${id}`)
  const match = await getLobbyMatch(id).catch(() => null)
  const isMember = !!match && match.members.some((m) => m.id === user.id)
  const visible = !!match && (isMember || (match.open && match.status === 'matched'))
  if (!match || !visible) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title="Lobby not found" description="This match was removed or you are not a player in it." />
      </div>
    )
  }
  const ticket = await getMatchTicket(id).catch(() => null)
  const host = match.members.find((m) => m.id === match.hostId) ?? match.members[0]
  const title = lobbyTitle(match, host?.name ?? 'Host')
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader eyebrow="Match lobby" title={title} description="This screen updates live when players join, the match starts or a result is verified." />
      {ticket ? (
        <section aria-labelledby="match-ticket-heading" className="flex flex-col gap-2">
          <h2 id="match-ticket-heading" className="font-display text-lg font-semibold">
            Match ticket
          </h2>
          <DGMatchTicket ticket={{ ...ticket, game_title: title }} viewerUserId={user.id} href={`/matches/${id}`} />
        </section>
      ) : null}
      <LobbyLive initial={match} viewerId={user.id} />
    </div>
  )
}
