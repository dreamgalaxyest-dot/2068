import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { OrbitHub } from '@/components/orbit/orbit-hub'
import { PageHeader } from '@/components/panel'
import { getSessionUser } from '@/lib/session'
import { isThreadId } from '@/lib/social/orbit'

export const metadata: Metadata = { title: 'The Orbit' }
export const dynamic = 'force-dynamic'

export default async function OrbitPage({ searchParams }: { searchParams: Promise<{ thread?: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/orbit')
  const { thread } = await searchParams
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Friends"
        title="The Orbit"
        description="Private chat, Squad Orbits and friends-only live sessions. Only members can read a thread or join its room."
      />
      <OrbitHub viewerId={user.id} initialThreadId={thread && isThreadId(thread) ? thread : undefined} />
    </div>
  )
}
