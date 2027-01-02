import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { OrbitHub, type OrbitTab } from '@/components/orbit/orbit-hub'
import { PageHeader } from '@/components/panel'
import { getSessionUser } from '@/lib/session'
import { namesFor } from '@/lib/social/names'
import { isThreadId } from '@/lib/social/orbit'

export const metadata: Metadata = { title: 'The Orbit' }
export const dynamic = 'force-dynamic'

const TABS: readonly OrbitTab[] = ['chats', 'friends', 'calls']

export default async function OrbitPage({ searchParams }: { searchParams: Promise<{ thread?: string; tab?: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/orbit')
  const { thread, tab } = await searchParams
  const names = await namesFor([user.id])
  const viewerTag = names.get(user.id)?.tag ?? user.name ?? 'player'
  const initialTab = TABS.find((t) => t === tab)
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Friends"
        title="The Orbit"
        description="Private chat, friend video and voice calls, Squad Orbits and friends-only live sessions. Only members can read a thread or join its room."
      />
      <OrbitHub
        viewerId={user.id}
        viewerTag={viewerTag}
        initialThreadId={thread && isThreadId(thread) ? thread : undefined}
        initialTab={initialTab}
      />
    </div>
  )
}
