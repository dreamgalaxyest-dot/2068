import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/auth-form'
import LanguageSelector from '@/components/i18n/LanguageSelector'
import { isAuthConfigured } from '@/lib/auth'
import { safeNextPath } from '@/lib/safe-redirect'
import { getSessionUser } from '@/lib/session'

export const metadata = { title: 'Sign in | Dream Galaxy EST' }

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const params = await searchParams
  const next = safeNextPath(params.next)
  if (await getSessionUser()) redirect(next)
  const accountsReady = isAuthConfigured()
  return (
    <>
      {!accountsReady ? (
        <p role="alert" className="mb-4 w-full rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Account sign-in is temporarily unavailable because this deployment is not connected to its database yet. Please try again shortly.
        </p>
      ) : params.reason === 'expired' ? (
        <p role="status" className="mb-4 w-full rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Session expired due to inactive membership. Sign in again to upgrade or continue in Fan Mode.
        </p>
      ) : null}
      <div className="mb-4 flex w-full justify-end">
        <LanguageSelector compact />
      </div>
      {accountsReady ? <AuthForm mode="sign-in" next={next} /> : null}
    </>
  )
}
