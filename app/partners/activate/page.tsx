import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Lock } from 'lucide-react'
import { IdentityControls, StripePayoutButton } from '@/components/account-forms'
import { CheckoutAgreementGate } from '@/components/partners/checkout-gate'
import { PageHeader, Panel } from '@/components/panel'
import { PlatformPasses } from '@/components/stripe-buy-button'
import { buttonVariants } from '@/components/ui/button'
import { getKycStatus } from '@/lib/kyc'
import { CHECKOUT_LOCK_TEXT } from '@/lib/partner-catalog'
import { getApplication } from '@/lib/partners'
import { getPayoutAccount } from '@/lib/payouts'
import { getSessionUser } from '@/lib/session'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Partner Program · Step 3 Checkout' }
export const dynamic = 'force-dynamic'

const KYC_COPY = {
  none: 'Not verified. Stripe checks your ID number securely; Dream Galaxy never sees or stores it.',
  pending: 'Verification started. Finish it in the Stripe window, then check the status.',
  verified: 'Verified. You can receive payouts.',
} as const

export default async function PartnerActivatePage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/partners/activate')
  const application = await getApplication(user.id)
  if (!application) redirect('/partners')

  const unlocked = application.status === 'PAYMENT_UNLOCKED' || application.status === 'ACTIVE'

  if (!unlocked) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <PageHeader
          eyebrow="Page 3 · Step 3"
          title="Partner Checkout"
          description="The DGE Monthly Partner Pass and Elite Annual Partner Pass checkout."
        />
        <Panel title="Checkout locked">
          <div className="flex flex-col items-start gap-4">
            <span className="flex size-12 items-center justify-center rounded-full border border-border bg-secondary/60 text-muted-foreground">
              <Lock className="size-6" aria-hidden="true" />
            </span>
            <p role="alert" className="text-base font-semibold text-balance">
              {CHECKOUT_LOCK_TEXT}
            </p>
            <p className="text-sm text-pretty text-muted-foreground">
              An administrator must review your paperwork, hold your live interview and click &ldquo;Unlock Partner
              Checkout&rdquo; before the $30 / $100 Stripe checkout appears here.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/partners/review" className={cn(buttonVariants(), 'px-4')}>
                View Step 2 status
              </Link>
              <Link href="/partners" className={cn(buttonVariants({ variant: 'outline' }), 'px-4')}>
                Back to Step 1
              </Link>
            </div>
          </div>
        </Panel>
      </div>
    )
  }

  const [kyc, account] = await Promise.all([
    getKycStatus(user.id).catch(() => 'none' as const),
    getPayoutAccount(user.id).catch(() => null),
  ])

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Page 3 · Step 3"
        title="Partner Checkout"
        description="Checkout is unlocked. Confirm the agreement, then choose your DGE partner pass. Payments go through Stripe only."
      />

      <Panel title="Partner passes" description="Checkout stays locked until you tick the 1099 Independent Contractor & 30-Day Seat Re-Qualification Agreement.">
        <CheckoutAgreementGate alreadyAccepted={Boolean(application.agreementAcceptedAt)}>
          <PlatformPasses />
        </CheckoutAgreementGate>
      </Panel>

      <Panel title="Identity verification" description="Required before any payout is sent. 18+ only for Stripe payouts and 1099 partner contracts.">
        <div className="flex flex-col gap-4">
          <p className={cn('text-sm', kyc === 'verified' ? 'text-success' : 'text-muted-foreground')}>{KYC_COPY[kyc]}</p>
          <IdentityControls status={kyc} />
        </div>
      </Panel>

      <Panel title="Stripe payouts" description="Creator earnings are paid through Stripe Connect. PayPal is not used.">
        <StripePayoutButton connected={Boolean(account?.stripeAccountId)} payoutsEnabled={Boolean(account?.payoutsEnabled)} />
        <p className="mt-3 text-xs text-muted-foreground">
          Active DGE Partners keep 90% of creator earnings. Standard creators keep 70%. A 1099 tax form is collected
          through Stripe Connect onboarding.
        </p>
      </Panel>
    </div>
  )
}
