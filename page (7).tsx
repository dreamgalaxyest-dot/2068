import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AdminSignInForm } from '@/components/admin/admin-sign-in-form'
import { getStaffRoles } from '@/lib/roles'
import { safeNextPath } from '@/lib/safe-redirect'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Admin sign in | Dream Galaxy EST' }
export const dynamic = 'force-dynamic'

export default async function AdminSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNextPath((await searchParams).next, '/admin')
  const user = await getSessionUser()
  if (user && (await getStaffRoles(user)).length > 0) redirect(next.startsWith('/admin') ? next : '/admin')
  return (
    <div className="mx-auto w-full max-w-md">
      <AdminSignInForm next={next.startsWith('/admin') ? next : '/admin'} signedInEmail={user?.email} />
    </div>
  )
}
