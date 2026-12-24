import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { GoLiveStudio } from '@/components/live/go-live-studio'
import { getLiveUser } from '@/lib/live/session-user'

export const metadata: Metadata = {
  title: 'Go Live',
  description: 'Broadcast your game or camera in a full-screen vertical live studio.',
}

export const dynamic = 'force-dynamic'

export default async function GoLivePage() {
  const user = await getLiveUser(await headers())
  // One solo room per account; viewers join it at /live/<roomId>. Ids are limited to the signaling pattern.
  const roomId = user ? `solo-${user.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}` : 'solo-guest'
  return <GoLiveStudio roomId={roomId} userName={user?.name ?? null} />
}
