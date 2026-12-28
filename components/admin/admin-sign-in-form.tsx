'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fingerprint, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PasswordInput } from '@/components/password-input'
import { authClient } from '@/lib/auth-client'
import { signInErrorMessage } from '@/lib/auth-errors'

const inputClass =
  'h-11 rounded-lg border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

type Access = {
  signedIn: boolean
  roles?: string[]
  emailVerified?: boolean
  listedAdmin?: boolean
  emailConfigured?: boolean
}

type Step = 'credentials' | 'code' | 'blocked'

export function AdminSignInForm({ next, signedInEmail }: { next: string; signedInEmail?: string }) {
  const router = useRouter()
  const [step, setStep] = useState<Step>(signedInEmail ? 'blocked' : 'credentials')
  const [email, setEmail] = useState(signedInEmail ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [access, setAccess] = useState<Access>()
  const [useBackup, setUseBackup] = useState(false)

  async function checkAccess() {
    const response = await fetch('/api/admin/access', { cache: 'no-store' })
    const result: Access = response.ok ? await response.json() : { signedIn: false }
    if (result.signedIn && result.roles && result.roles.length > 0) {
      router.push(next)
      router.refresh()
      return
    }
    setAccess(result)
    setStep('blocked')
  }

  async function afterAuth() {
    setError(undefined)
    try {
      await checkAccess()
    } catch {
      setError('Signed in, but the access check failed. Reload the page and try again.')
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const address = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    setEmail(address)
    setPending(true)
    setError(undefined)
    const result = await authClient.signIn.email({ email: address, password })
    if (result.error) {
      setPending(false)
      setError(signInErrorMessage(result.error))
      return
    }
    if ((result.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      setPending(false)
      setStep('code')
      return
    }
    await afterAuth()
    setPending(false)
  }

  async function onPasskey() {
    setPending(true)
    setError(undefined)
    const result = await authClient.signIn.passkey()
    if (result?.error) {
      setPending(false)
      setError('Fingerprint sign-in was cancelled or is not set up on this device. Use your password instead.')
      return
    }
    await afterAuth()
    setPending(false)
  }

  async function onVerifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = String(new FormData(event.currentTarget).get('code') ?? '').replace(/\s/g, '')
    setPending(true)
    setError(undefined)
    const result = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice: false })
    if (result.error) {
      setPending(false)
      setError('That code is not valid. Try again.')
      return
    }
    await afterAuth()
    setPending(false)
  }

  async function resendVerification() {
    setPending(true)
    setError(undefined)
    setNotice(undefined)
    const result = await authClient.sendVerificationEmail({ email, callbackURL: next })
    setPending(false)
    if (result.error) setError('Could not send the verification email. Try again in a minute.')
    else setNotice('Verification email sent. Open the link in it, then sign in again.')
  }

  async function useAnotherAccount() {
    setPending(true)
    await authClient.signOut().catch(() => undefined)
    window.location.replace('/admin/sign-in')
  }

  const cardClass = 'flex w-full flex-col gap-5 rounded-2xl border border-border bg-card p-6'
  const alert = error ? (
    <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {error}
    </p>
  ) : null
  const status = notice ? (
    <p role="status" className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground">
      {notice}
    </p>
  ) : null

  if (step === 'code') {
    return (
      <form onSubmit={onVerifyCode} className={cardClass}>
        <div>
          <h1 className="font-display text-xl font-bold">Two-factor verification</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {useBackup ? 'Enter one of your unused backup codes.' : 'Enter the 6-digit code from your authenticator app.'}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="admin-code" className="text-sm font-medium">
            {useBackup ? 'Backup code' : 'Authentication code'}
          </label>
          <input
            id="admin-code"
            name="code"
            required
            autoFocus
            autoComplete="one-time-code"
            inputMode={useBackup ? 'text' : 'numeric'}
            className={inputClass}
          />
        </div>
        {alert}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? 'Verifying…' : 'Verify and continue'}
        </Button>
        <button
          type="button"
          onClick={() => {
            setUseBackup((v) => !v)
            setError(undefined)
          }}
          className="text-center text-sm font-medium text-accent hover:underline"
        >
          {useBackup ? 'Use authenticator app instead' : 'Use a backup code instead'}
        </button>
      </form>
    )
  }

  if (step === 'blocked') {
    const needsVerification = Boolean(access?.listedAdmin && access.emailVerified === false) || (!access && Boolean(signedInEmail))
    return (
      <div className={cardClass}>
        <div>
          <h1 className="font-display text-xl font-bold">No admin access yet</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You are signed in as <span className="font-medium text-foreground">{email}</span>, but this account cannot open the control room.
          </p>
        </div>
        {needsVerification ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Admin accounts must have a verified email. Send yourself a fresh verification link, open it, then sign in again.
            </p>
            {access && access.emailConfigured === false ? (
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                Email delivery is not configured for this site (RESEND_API_KEY is missing), so verification emails cannot be sent yet.
              </p>
            ) : null}
            <Button type="button" size="lg" onClick={resendVerification} disabled={pending}>
              {pending ? 'Sending…' : 'Send verification email'}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            This email is not listed as an admin and has no staff role. Ask a super admin to grant a role, or sign in with a different account.
          </p>
        )}
        {alert}
        {status}
        <Button type="button" variant="outline" size="lg" onClick={useAnotherAccount} disabled={pending}>
          Sign in with a different account
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className={cardClass}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="font-display text-xl font-bold">Admin sign in</h1>
          <p className="mt-1 text-sm text-muted-foreground">For staff and tournament admins. Players sign in on the main page.</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="admin-email" className="text-sm font-medium">
          Admin email
        </label>
        <input id="admin-email" name="email" type="email" required autoFocus autoComplete="email" defaultValue={email} className={inputClass} />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="admin-password" className="text-sm font-medium">
          Password
        </label>
        <PasswordInput id="admin-password" name="password" required minLength={8} autoComplete="current-password" className={inputClass} />
        <Link href="/forgot-password" className="self-end text-sm font-medium text-accent hover:underline">
          Forgot password?
        </Link>
      </div>
      {alert}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? 'Please wait…' : 'Sign in to admin'}
      </Button>
      <Button type="button" variant="outline" size="lg" onClick={onPasskey} disabled={pending}>
        <Fingerprint aria-hidden="true" />
        Sign in with fingerprint
      </Button>
      <Link href="/sign-in" className="text-center text-sm font-medium text-muted-foreground hover:text-foreground hover:underline">
        Player sign in
      </Link>
    </form>
  )
}
