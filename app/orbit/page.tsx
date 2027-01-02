import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { OrbitHub } from '@/components/orbit/orbit-hub'
import { PageHeader } from '@/components/panel'
import { getSessionUser } from '@/lib/session'
import { namesFor } from '@/lib/social/names'
import { isThreadId } from '@/lib/social/orbit'

export const metadata: Metadata = { title: 'The Orbit' }
export const dynamic = 'force-dynamic'

export default async function OrbitPage({ searchParams }: { searchParams: Promise<{ thread?: string; calls?: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/orbit')
  const { thread, calls } = await searchParams
  const names = await namesFor([user.id])
  const me = names.get(user.id)
  const viewer = { userId: user.id, tag: me?.tag ?? user.name ?? 'player', avatar: me?.avatar ?? '' }
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Friends"
        title="The Orbit"
        description="Private chat, 1-on-1 and group FaceTime video/voice calls, Squad screen sharing and Watch Parties. Only members can read a thread or join its room."
      />
      <OrbitHub
        viewerId={user.id}
        viewerTag={viewer.tag}
        viewerAvatar={viewer.avatar}
        initialThreadId={thread && isThreadId(thread) ? thread : undefined}
        initialTab={calls === '1' ? 'calls' : undefined}
      />
    </div>
  )
}
