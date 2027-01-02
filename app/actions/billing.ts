'use server'

import { revalidatePath } from 'next/cache'
import { setCancelAtPeriodEnd } from '@/lib/billing'
import { refreshIdentity, startIdentityCheck } from '@/lib/kyc'
import { refreshConnectStatus, startStripeConnectOnboarding, unlinkPayoutAccount } from '@/lib/payouts'
import { HttpError, requireUser } from '@/lib/session'
import { trustedRequestOrigin } from '@/lib/site-url'

export type BillingState = { error?: string; ok?: boolean }

function fail(error: unknown): { error: string } {
  if (error instanceof HttpError) return { error: error.message }
  console.error('[billing] unexpected failure', error)
  return { error: 'Something went wrong. Please try again.' }
}

const refresh = () => revalidatePath('/partners/activate')

export async function cancelSubscriptionAction(cancel: boolean): Promise<BillingState> {
  try {
    await setCancelAtPeriodEnd(await requireUser(), cancel === true)
    refresh()
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

/** Starts Stripe Connect Express onboarding so creator payouts and 1099 tax details stay in Stripe. */
export async function startStripePayoutAction(): Promise<{ url: string } | { error: string }> {
  try {
    const url = await startStripeConnectOnboarding(await requireUser())
    refresh()
    return url
  } catch (error) {
    return fail(error)
  }
}

export async function refreshPayoutStatusAction(): Promise<BillingState> {
  try {
    await refreshConnectStatus(await requireUser())
    refresh()
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function unlinkPayoutAction(): Promise<BillingState> {
  try {
    await unlinkPayoutAccount(await requireUser())
    refresh()
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function startIdentityAction(): Promise<{ url: string } | { error: string }> {
  try {
    const user = await requireUser()
    const url = await startIdentityCheck(user, `${await trustedRequestOrigin()}/partners/activate?identity=return`)
    refresh()
    return { url }
  } catch (error) {
    return fail(error)
  }
}

export async function refreshIdentityAction(): Promise<BillingState> {
  try {
    await refreshIdentity(await requireUser())
    refresh()
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}
