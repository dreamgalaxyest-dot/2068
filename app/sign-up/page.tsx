import { redirect } from 'next/navigation'
import { AuthForm } from '@/components/auth-form'
import LanguageSelector from '@/components/i18n/LanguageSelector'
import { isAuthConfigured } from '@/lib/auth'
import { safeNextPath } from '@/lib/safe-redirect'
import { getSessionUser } from '@/lib/session'

export const metadata = { title: 'Create account | Dream Galaxy EST' }

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNextPath((await searchParams).next)
  if (await getSessionUser()) redirect(next)
  if (!isAuthConfigured()) {
    return (
      <p role="alert" className="mb-4 w-full rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
        Account creation is temporarily unavailable because this deployment is not connected to its database yet. Please try again shortly.
      </p>
    )
  }
  return (
    <>
      <div className="mb-4 flex w-full justify-end">
        <LanguageSelector compact />
      </div>
      <AuthForm mode="sign-up" next={next} />
    </>
  )
}
