import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Coins } from 'lucide-react'
import { TrialLockoutGate } from '@/components/billing/trial-lockout-gate'
import { PageHeader, Panel } from '@/components/panel'
import { PlatformPasses } from '@/components/pass-cards'
import { buttonVariants } from '@/components/ui/button'
import { getMembership } from '@/lib/access'
import { getWalletView } from '@/lib/arena/wallet-view'
import { getBilling, type Billing } from '@/lib/billing'
import { PASSES, RENEW_WINDOW_DAYS, formatCb } from '@/lib/pass-catalog'
import { getSessionUser } from '@/lib/session'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Membership' }
export const dynamic = 'force-dynamic'

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null

function PassStatus({ billing }: { billing: Billing | null }) {
  const end = billing?.currentPeriodEnd ? new Date(billing.currentPeriodEnd) : null
  const active = (billing?.status === 'active' || billing?.status === 'trialing') && end !== null && end.getTime() > Date.now()
  const freeEnd = billing?.freeMonthEndsAt && new Date(billing.freeMonthEndsAt) > new Date() ? date(billing.freeMonthEndsAt) : null

  if (active && billing) {
    return (
      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Pass</dt>
          <dd className="mt-1 font-semibold">{billing.plan ? PASSES[billing.plan].label : 'DG Platform Pass'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Active until</dt>
          <dd className="mt-1 font-semibold">{date(billing.currentPeriodEnd)}</dd>
        </div>
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Passes do not renew by themselves and nothing is charged automatically. You can renew with CloutBucks during the last {RENEW_WINDOW_DAYS} days.
        </p>
      </dl>
    )
  }

  return (
    <p className="text-sm text-pretty text-muted-foreground">
      {freeEnd
        ? `Your first month is free until ${freeEnd}. Get a pass any time to keep playing after it ends.`
        : 'You do not have an active pass. Get one with CloutBucks to keep backing, hosting and playing matches.'}
    </p>
  )
}

export default async function BillingPage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/billing')

  const [billing, membership, wallet] = await Promise.all([
    getBilling(user).catch(() => null),
    getMembership(user).catch(() => null),
    getWalletView(user.id),
  ])
  const trialEnded = membership?.membershipStatus === 'EXPIRED' && membership.freeTrialExpired
  const fanMode = membership?.membershipStatus === 'FAN_MODE'

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      {trialEnded ? <TrialLockoutGate activateHref="#passes" /> : null}
      <PageHeader eyebrow="Account" title="Membership" description="Your DG Platform Pass. Everything on Dream Galaxy is paid for in CloutBucks." />

      <Panel title="Your pass">
        <PassStatus billing={billing} />
      </Panel>

      <Panel id="passes" title="DG Platform Passes" description="Pay from your CloutBucks wallet. No cards, no cash.">
        <div className="flex flex-col gap-5">
          <p className="flex items-center gap-2 text-sm">
            <Coins className="size-4 text-primary" aria-hidden="true" />
            <span className="text-muted-foreground">Your balance</span>
            <span className="font-semibold tabular-nums">{formatCb((wallet?.cloutbucksCents ?? 0) / 100)}</span>
          </p>
          <PlatformPasses />
        </div>
      </Panel>

      {fanMode ? (
        <Panel title="Fan Mode" description="You are spectating for free.">
          <p className="text-sm text-pretty text-muted-foreground">
            You can watch streams, chat, follow rankings and back players. Matchmaking, challenges, going live and tournaments unlock when
            you get a pass above.
          </p>
        </Panel>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Link href="/wallet" className={cn(buttonVariants({ variant: 'outline' }), 'px-4')}>
          Open wallet
        </Link>
        <Link href="/profile" className={cn(buttonVariants({ variant: 'outline' }), 'px-4')}>
          Back to profile
        </Link>
      </div>
    </div>
  )
}
