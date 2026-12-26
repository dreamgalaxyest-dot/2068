'use client'

import useSWR from 'swr'
import DGMatchTicket, { type MatchTicketData } from '@/components/matches/DGMatchTicket'

type TicketsResponse = { tickets?: MatchTicketData[]; error?: string }

async function fetchTickets(url: string): Promise<TicketsResponse> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Could not load match tickets.')
  return res.json()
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
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (mine) params.set('mine', '1')
  const query = params.toString() ? `?${params.toString()}` : ''
  const { data, error, isLoading } = useSWR(`/api/matches/tickets${query}`, fetchTickets, {
    refreshInterval: 30_000,
    shouldRetryOnError: false,
  })

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading match tickets...</p>
  if (error) return <p role="alert" className="text-sm text-destructive">{error.message}</p>

  const tickets = data?.tickets ?? []
  if (tickets.length === 0) return <p className="text-sm text-muted-foreground">{emptyMessage}</p>

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tickets.map((ticket) => (
        <DGMatchTicket key={ticket.id} ticket={ticket} viewerUserId={viewerUserId} />
      ))}
    </div>
  )
}
