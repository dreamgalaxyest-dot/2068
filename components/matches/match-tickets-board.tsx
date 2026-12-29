'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import DGMatchTicket, { type MatchTicketData } from '@/components/matches/DGMatchTicket'

type TicketsResponse = { tickets?: MatchTicketData[]; isAdmin?: boolean; error?: string }

async function fetchTickets(url: string): Promise<TicketsResponse> {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(typeof json?.error === 'string' ? json.error : 'Could not load match tickets.')
  return json
}

export function MatchTicketsBoard({
  viewerUserId,
  status,
  mine = false,
  emptyMessage = 'No match tickets yet.',
}: {
  viewerUserId?: string
  status?: 'open' | 'locked_in_escrow' | 'settled'
  mine?: boolean
  emptyMessage?: string
}) {
  const router = useRouter()
  const [joining, setJoining] = useState<string | null>(null)
  const [joinError, setJoinError] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (mine) params.set('mine', '1')
  const query = params.toString() ? `?${params.toString()}` : ''
  const { data, error, isLoading, mutate } = useSWR(`/api/matches/tickets${query}`, fetchTickets, {
    refreshInterval: 15_000,
    shouldRetryOnError: false,
  })

  async function join(matchId: string, ticket: MatchTicketData) {
    setJoinError('')
    setJoining(matchId)
    try {
      const res = await fetch('/api/matches/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ matchId, platform: ticket.platform || undefined, crossplay: true }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json?.error === 'string' ? json.error : json?.error?.message ?? 'Could not join this match.')
      await mutate()
      router.push(`/matches/${matchId}`)
      router.refresh()
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : 'Could not join this match.')
    } finally {
      setJoining(null)
    }
  }

  async function removeTicket(ticketId: string) {
    setJoinError('')
    setDeleting(ticketId)
    try {
      const res = await fetch(`/api/matches/tickets/${ticketId}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json?.error === 'string' ? json.error : json?.error?.message ?? 'Could not delete this ticket.')
      await mutate()
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : 'Could not delete this ticket.')
    } finally {
      setDeleting(null)
    }
  }

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading match tickets...</p>
  if (error) return <p role="alert" className="text-sm text-destructive">{error.message}</p>

  const tickets = data?.tickets ?? []
  if (tickets.length === 0) return <p className="text-sm text-muted-foreground">{emptyMessage}</p>

  return (
    <div className="flex flex-col gap-3">
      {joinError ? <p role="alert" className="text-sm text-destructive">{joinError}</p> : null}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] justify-items-center gap-4">
        {tickets.map((ticket) => {
          const matchId = ticket.match_id || ticket.id
          const href = `/matches/${matchId}`
          const openSlot = !ticket.player2_id && ticket.status !== 'settled'
          return (
            <DGMatchTicket
              key={ticket.id}
              ticket={ticket}
              viewerUserId={viewerUserId}
              href={href}
              onJoinMatch={openSlot && !mine ? (id) => void join(id, ticket) : undefined}
              joinPending={joining === matchId}
              onDelete={data?.isAdmin ? (id) => void removeTicket(id) : undefined}
              deletePending={deleting === ticket.id}
            />
          )
        })}
      </div>
    </div>
  )
}
