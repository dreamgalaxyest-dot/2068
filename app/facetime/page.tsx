import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { FaceTimeHome } from '@/components/facetime/facetime-home'
import { getSessionUser } from '@/lib/session'
import { namesFor } from '@/lib/social/names'

export const metadata: Metadata = { title: 'DGE Friend FaceTime' }
export const dynamic = 'force-dynamic'

export default async function FaceTimePage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/facetime')
  const names = await namesFor([user.id])
  const me = names.get(user.id)
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <FaceTimeHome viewer={{ userId: user.id, tag: me?.tag ?? user.name ?? 'player', avatar: me?.avatar ?? '' }} />
    </div>
  )
}
