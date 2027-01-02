import type { Metadata } from 'next'
import Link from 'next/link'
import { Lock, UsersRound } from 'lucide-react'
import { PageHeader, Panel } from '@/components/panel'
import { PartnerApplicationForm } from '@/components/partners/partner-application-form'
import { buttonVariants } from '@/components/ui/button'
import {
  ELITE_TIER_PRICE,
  MONTHLY_ROSTER_SEATS,
  MONTHLY_TIER_PRICE,
  PARTNER_MINIMUMS,
  PARTNER_STATUS_LABEL,
} from '@/lib/partner-catalog'
import { activeSeatCount, getApplication } from '@/lib/partners'
import { getSessionUser } from '@/lib/session'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Partner Program' }
export const dynamic = 'force-dynamic'

function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [
    { n: 1, label: 'Qualification & Proof of Numbers', href: '/partners' },
    { n: 2, label: 'Paperwork Review & Live Interview', href: '/partners/review' },
    { n: 3, label: 'Partner Checkout', href: '/partners/activate' },
  ]
  return (
    <ol className="grid gap-2 sm:grid-cols-3" aria-label="Partner Program steps">
      {steps.map((s) => (
        <li
          key={s.n}
          className={cn(
            'rounded-xl border px-4 py-3 text-sm',
            s.n === current ? 'border-primary/60 bg-primary/10 font-semibold text-foreground' : 'border-border bg-card/60 text-muted-foreground',
          )}
        >
          <span className="mr-2 inline-flex size-5 items-center justify-center rounded-full border border-current text-xs">{s.n}</span>
          {s.label}
        </li>
      ))}
    </ol>
  )
}

export default async function PartnersPage() {
  const user = await getSessionUser()
  const [application, seats] = await Promise.all([
    user ? getApplication(user.id) : Promise.resolve(null),
    activeSeatCount(),
  ])
  const rosterLine =
    seats >= MONTHLY_ROSTER_SEATS
      ? `${MONTHLY_ROSTER_SEATS} of ${MONTHLY_ROSTER_SEATS} Seats Active`
      : `${seats} of ${MONTHLY_ROSTER_SEATS} Seats Active`

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Page 1 · Step 1"
        title="Partner Program"
        description="DGE Partner seats for Twitch and Kick creators. Prove your numbers, pass paperwork review and a live interview, then unlock partner checkout."
      />
      <Steps current={1} />

      <Panel title="Partner roster" description="Scarcity is part of the program. Seats are limited and re-qualified every 30 days.">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-primary/40 bg-primary/10 p-4">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-primary uppercase">
              <UsersRound className="size-4" aria-hidden="true" /> Monthly Partner Roster ({MONTHLY_TIER_PRICE})
            </p>
            <p className="mt-2 font-display text-lg font-bold">{rosterLine}</p>
            <p className="text-xs text-muted-foreground">Re-evaluated every 30 days</p>
          </div>
          <div className="rounded-xl border border-border bg-secondary/40 p-4">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <Lock className="size-4" aria-hidden="true" /> Elite Annual Roster ({ELITE_TIER_PRICE})
            </p>
            <p className="mt-2 font-display text-lg font-bold">LOCKED — Unlocks at Next Platform Milestone</p>
          </div>
        </div>
      </Panel>

      <Panel title="Required minimums" description="You must prove every item below in your application.">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <li className="rounded-lg border border-border bg-card/60 px-3 py-2">
            <strong>{PARTNER_MINIMUMS.followersMin} to {PARTNER_MINIMUMS.followersMax}+ followers</strong> on Twitch or Kick
          </li>
          <li className="rounded-lg border border-border bg-card/60 px-3 py-2">
            <strong>{PARTNER_MINIMUMS.avgViewersMin}–{PARTNER_MINIMUMS.avgViewersMax}+ average concurrent viewers</strong>
          </li>
          <li className="rounded-lg border border-border bg-card/60 px-3 py-2">
            <strong>{PARTNER_MINIMUMS.weeklyHoursMin}+ hours streamed</strong> in the last 30 days
          </li>
          <li className="rounded-lg border border-border bg-card/60 px-3 py-2">
            <strong>Analytics screenshot</strong> showing the 30-day numbers
          </li>
        </ul>
      </Panel>

      {application && application.status !== 'REJECTED' ? (
        <Panel title="Your application" description="Step 1 is complete. Continue to Step 2.">
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              Status: <strong>{PARTNER_STATUS_LABEL[application.status]}</strong>
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/partners/review" className={cn(buttonVariants(), 'px-4')}>
                Go to Step 2 · Paperwork &amp; Live Interview
              </Link>
              {application.status === 'PAYMENT_UNLOCKED' || application.status === 'ACTIVE' ? (
                <Link href="/partners/activate" className={cn(buttonVariants({ variant: 'outline' }), 'px-4')}>
                  Go to Step 3 · Partner Checkout
                </Link>
              ) : null}
            </div>
          </div>
        </Panel>
      ) : (
        <Panel
          title={application?.status === 'REJECTED' ? 'Reapply' : 'Application form'}
          description="Submitting sets your status to UNDER_REVIEW and unlocks Page 2."
        >
          {application?.status === 'REJECTED' ? (
            <p className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {application.adminNote ?? 'Your previous application was not approved. You can apply again below.'}
            </p>
          ) : null}
          {!user ? (
            <div className="flex flex-col gap-3 text-sm">
              <p className="text-muted-foreground">Sign in to submit a partner application. You must be 18 or older for partner contracts and Stripe payouts.</p>
              <Link href="/sign-in?next=/partners" className={cn(buttonVariants(), 'self-start px-4')}>
                Sign in to apply
              </Link>
            </div>
          ) : (
            <PartnerApplicationForm
              resubmit={application?.status === 'REJECTED'}
              defaults={
                application
                  ? {
                      handle: application.handle,
                      email: application.email,
                      platform: application.platform,
                      channelUrl: application.channelUrl,
                      avgViewers: application.avgViewers,
                      followers: application.followers,
                      weeklyHours: application.weeklyHours,
                      screenshotUrl: application.screenshotUrl,
                      primaryGames: application.primaryGames,
                      pitch: application.pitch,
                    }
                  : { handle: user.name, email: user.email }
              }
            />
          )}
        </Panel>
      )}
    </div>
  )
}
