import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CancelButton, IdentityControls, PayoutForm } from '@/components/account-forms'
import { TrialLockoutGate } from '@/components/billing/trial-lockout-gate'
import { getMembership } from '@/lib/access'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { PlanPicker } from '@/components/plan-picker'
import { PlatformPasses } from '@/components/stripe-buy-button'
import { buttonVariants } from '@/components/ui/button'
import { getBilling, type Billing } from '@/lib/billing'
import { getKycStatus, refreshIdentity } from '@/lib/kyc'
import { getPayoutAccount, isPayPalConfigured } from '@/lib/payouts'
import { getSessionUser } from '@/lib/session'
import { isStripeConfigured, liveCheckoutProblem } from '@/lib/stripe-runtime'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Billing & payouts' }
export const dynamic = 'force-dynamic'

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null

const KYC_COPY = {
  none: 'Not verified. Stripe checks your ID number securely; Dream Galaxy never sees or stores it.',
  pending: 'Verification started. Finish it in the Stripe window, then check the status.',
  verified: 'Verified. You can receive payouts.',
} as const

function SubscriptionSummary({ billing }: { billing: Billing }) {
  const freeEnd = billing.freeMonthEndsAt && new Date(billing.freeMonthEndsAt) > new Date() ? date(billing.freeMonthEndsAt) : null
  const plan = billing.plan ? `${billing.plan === 'monthly' ? 'Monthly $30' : 'Yearly $100'}` : null

  if (billing.status === 'trialing' || billing.status === 'active' || billing.status === 'past_due') {
    return (
      <div className="flex flex-col gap-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Plan</dt>
            <dd className="mt-1 font-semibold">{plan ?? 'Subscribed'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Status</dt>
            <dd className="mt-1 font-semibold capitalize">
              {billing.status === 'trialing' ? `Free month, first charge ${date(billing.trialEnd) ?? 'soon'}` : billing.status.replace('_', ' ')}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Card</dt>
            <dd className="mt-1 font-semibold capitalize">
              {billing.cardBrand} {billing.cardFunding} ending {billing.cardLast4}
            </dd>
          </div>
        </dl>
        {billing.status === 'past_due' ? (
          <p role="alert" className="text-sm text-destructive">
            Your last payment failed. Update your card to keep your plan.
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {billing.cancelAtPeriodEnd
            ? `Your plan ends on ${date(billing.currentPeriodEnd) ?? 'the end of this period'}.`
            : `Renews on ${date(billing.currentPeriodEnd ?? billing.trialEnd) ?? 'the next billing date'}.`}
        </p>
        <CancelButton cancelling={billing.cancelAtPeriodEnd} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {billing.status === 'rejected' ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {billing.rejectionReason ?? 'That card was declined.'} You were not charged.
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {freeEnd
          ? `Your first month is free until ${freeEnd}. Pick a plan now and your first charge happens after it ends.`
          : 'Your free first month has ended. Pick a plan to keep backing and hosting matches.'}
      </p>
      <PlanPicker freeMonthActive={Boolean(freeEnd)} />
    </div>
  )
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ identity?: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/billing')
  const { identity } = await searchParams
  if (identity === 'return' && isStripeConfigured()) await refreshIdentity(user).catch(() => undefined)

  const [billing, account, kyc, membership] = await Promise.all([
    getBilling(user).catch(() => null),
    getPayoutAccount(user.id).catch(() => null),
    getKycStatus(user.id).catch(() => 'none' as const),
    getMembership(user).catch(() => null),
  ])
  const trialEnded = membership?.membershipStatus === 'EXPIRED' && membership.freeTrialExpired
  const fanMode = membership?.membershipStatus === 'FAN_MODE'
  const stripeProblem = liveCheckoutProblem()

  if (!billing || stripeProblem) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        {trialEnded ? <TrialLockoutGate /> : null}
        <EmptyState title="Billing is unavailable" description={stripeProblem ?? 'Payments are not configured for this deployment yet.'} />
        <Panel id="passes" title="DG Platform Passes" description="Pick a 30-day or annual pass and check out securely with Stripe.">
          <PlatformPasses />
        </Panel>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      {trialEnded ? <TrialLockoutGate activateHref="#plans" /> : null}
      <PageHeader eyebrow="Account" title="Billing & payouts" description="Your plan, identity check and weekly payout account." />

      <div id="plans" className="scroll-mt-24">
        <Panel title="Subscription" description="Monthly $30 or yearly $100. The first month is free.">
          <SubscriptionSummary billing={billing} />
        </Panel>
      </div>

      <Panel id="passes" title="DG Platform Passes" description="Pick a 30-day or annual pass and check out securely with Stripe.">
        <PlatformPasses />
      </Panel>

      {fanMode ? (
        <Panel title="Fan Mode" description="You are spectating for free.">
          <p className="text-sm text-pretty text-muted-foreground">
            You can watch streams, chat, follow rankings and back players. Matchmaking, challenges, going live, tournaments
            and payouts unlock when you activate a membership above.
          </p>
        </Panel>
      ) : (
        <>
          <Panel title="Identity verification" description="Required before any payout is sent.">
            <div className="flex flex-col gap-4">
              <p className={cn('text-sm', kyc === 'verified' ? 'text-success' : 'text-muted-foreground')}>{KYC_COPY[kyc]}</p>
              <IdentityControls status={kyc} />
            </div>
          </Panel>

          <Panel
            title="Payout account"
            description={
              isPayPalConfigured()
                ? 'Approved winnings are paid out every Friday through PayPal.'
                : 'Weekly Friday payouts go through PayPal. Disbursement is not switched on yet, but you can link your account now.'
            }
          >
            <PayoutForm email={account?.paypalEmail ?? null} />
          </Panel>
        </>
      )}

      <Link href="/profile" className={cn(buttonVariants({ variant: 'outline' }), 'self-start px-4')}>
        Back to profile
      </Link>
    </div>
  )
}
