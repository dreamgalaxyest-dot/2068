import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/auth-form'
import { safeNextPath } from '@/lib/safe-redirect'
import { getSessionUser } from '@/lib/session'

export const metadata = { title: 'Sign in | Dream Galaxy EST' }

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const params = await searchParams
  const next = safeNextPath(params.next)
  if (await getSessionUser()) redirect(next)
  return (
    <>
      {params.reason === 'expired' ? (
        <p role="status" className="mb-4 w-full rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Session expired due to inactive membership. Sign in again to upgrade or continue in Fan Mode.
        </p>
      ) : null}
      <AuthForm mode="sign-in" next={next} />
    </>
  )
}
