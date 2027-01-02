import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CheckCircle2, Circle, Lock } from 'lucide-react'
import { PageHeader, Panel } from '@/components/panel'
import { InterviewScheduler } from '@/components/partners/interview-scheduler'
import { buttonVariants } from '@/components/ui/button'
import { PARTNER_STATUS_LABEL, type PartnerStatus } from '@/lib/partner-catalog'
import { getApplication } from '@/lib/partners'
import { getSessionUser } from '@/lib/session'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Partner Program · Step 2' }
export const dynamic = 'force-dynamic'

const ORDER = ['UNDER_REVIEW', 'INTERVIEW_APPROVED', 'PAYMENT_UNLOCKED'] as const
const LABELS: Record<'UNDER_REVIEW' | 'INTERVIEW_APPROVED' | 'PAYMENT_UNLOCKED', string> = {
  UNDER_REVIEW: 'Paperwork review (Twitch/Kick metrics)',
  INTERVIEW_APPROVED: 'Live interview scheduling',
  PAYMENT_UNLOCKED: 'Step 3 checkout unlocked',
}

function Timeline({ status }: { status: PartnerStatus }) {
  const reached = status === 'ACTIVE' || status === 'REJECTED' ? ORDER.length : Math.max(0, ORDER.indexOf(status))
  return (
    <ol className="flex flex-col gap-3">
      {ORDER.map((s, i) => {
        const done = status === 'ACTIVE' || i < reached
        const current = status !== 'ACTIVE' && i === reached
        return (
          <li key={s} className="flex items-center gap-3 text-sm">
            {done || current ? (
              <CheckCircle2 className={cn('size-5 shrink-0', done ? 'text-success' : 'text-primary')} aria-hidden="true" />
            ) : (
              <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            <span className={cn(current && 'font-semibold text-foreground', !current && !done && 'text-muted-foreground')}>
              {LABELS[ORDER[i]]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export default async function PartnerReviewPage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/partners/review')
  const application = await getApplication(user.id)
  if (!application) redirect('/partners')

  const unlocked = application.status === 'PAYMENT_UNLOCKED' || application.status === 'ACTIVE'
  const interviewOpen = application.status === 'INTERVIEW_APPROVED'

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Page 2 · Step 2"
        title="Paperwork Review & Live Interview Gate"
        description="Track your application in real time. The Step 3 partner checkout stays locked until an admin marks your live interview passed."
      />

      <Panel title="Application status" description={`Current status: ${PARTNER_STATUS_LABEL[application.status]}`}>
        <div className="flex flex-col gap-4">
          <Timeline status={application.status} />
          {application.status === 'UNDER_REVIEW' ? (
            <p className="rounded-xl border border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
              An administrator is reviewing your Twitch/Kick metrics and analytics screenshot. When approved, the live
              interview scheduler unlocks here.
            </p>
          ) : null}
          {application.status === 'INTERVIEW_APPROVED' ? (
            <div className="rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm">
              Paperwork approved. Pick a date, time and interview room below. Your interviewer will meet you in the Orbit
              Video Call room or on Discord.
            </div>
          ) : null}
          {unlocked ? (
            <div className="flex flex-col gap-3 rounded-xl border border-success/40 bg-success/10 p-4 text-sm">
              <p className="font-semibold text-success">Interview passed. Page 3 partner checkout is unlocked.</p>
              <Link href="/partners/activate" className={cn(buttonVariants(), 'self-start px-4')}>
                Continue to Step 3 · Partner Checkout
              </Link>
            </div>
          ) : null}
          {application.status === 'REJECTED' ? (
            <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
              <p className="font-semibold text-destructive">{application.adminNote ?? 'This application was not approved.'}</p>
              <Link href="/partners" className={cn(buttonVariants({ variant: 'outline' }), 'self-start px-4')}>
                Back to Step 1
              </Link>
            </div>
          ) : null}
          {!unlocked && application.status !== 'REJECTED' ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Lock className="size-3.5" aria-hidden="true" />
              🔒 Locked: Complete Twitch/Kick Metrics Review &amp; Live Interview to Unlock
            </p>
          ) : null}
        </div>
      </Panel>

      {interviewOpen ? (
        <Panel title="Live Interview Scheduler" description="Choose your interview time and how we meet.">
          <InterviewScheduler
            defaultWhen={application.interviewAt}
            defaultMethod={application.interviewMethod}
            defaultDiscord={application.discordHandle}
          />
        </Panel>
      ) : null}

      {application.interviewAt ? (
        <Panel title="Scheduled interview">
          <p className="text-sm">
            {new Date(application.interviewAt).toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' })} ·{' '}
            {application.interviewMethod === 'discord'
              ? `Discord (${application.discordHandle ?? 'handle not set'})`
              : 'Orbit Video Call'}
          </p>
        </Panel>
      ) : null}
    </div>
  )
}
