'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Eye } from 'lucide-react'
import { SiteFooter } from '@/components/site-footer'
import type { RankTier } from '@/lib/data'
import type { PlayerMode } from '@/lib/progression'
import type { MembershipStatus } from '@/lib/tiers'
import { BackingAlerts } from '@/components/backing-alerts'
import { CosmicHeader } from '@/components/cosmic-header'
import { FaceTimeProvider } from '@/components/facetime/facetime-provider'
import { ReciprocityModal } from '@/components/reciprocity-modal'
import { PoliciesAgreementModal } from '@/components/policies-agreement-modal'
import { QuotaPopup } from '@/components/quota/quota-popup'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type ShellViewer = { userId: string; tag: string; rating: number; tier: RankTier; mode: PlayerMode; avatar: string }

/** Routes a player with an expired free trial can still open: choosing a plan, help, and signing in. */
const OPEN_WHEN_EXPIRED = ['/partners', '/billing', '/help', '/support', '/terms', '/privacy', '/community-rules', '/onboarding', '/sign-in', '/admin/sign-in', '/sign-up', '/forgot-password', '/reset-password']

/** Competitive pages Fan Mode cannot open. Watching, chat, rankings and backing stay available. */
const FAN_MODE_LOCKED = ['/matchmaking', '/go-live', '/wallet', '/payouts']

const matches = (pathname: string, routes: string[]) => routes.some((p) => pathname === p || pathname.startsWith(`${p}/`))

function FanModeLock() {
  return (
    <section
      aria-labelledby="fan-lock-title"
      className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-2xl border border-border bg-card/80 p-8 text-center backdrop-blur"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Eye className="size-6" aria-hidden />
      </span>
      <h1 id="fan-lock-title" className="font-heading text-2xl font-semibold text-balance">
        Competing is off in Fan Mode
      </h1>
      <p className="text-pretty text-muted-foreground">
        Matchmaking, challenges, going live and payouts need an active membership. You can still watch streams, chat, follow
        rankings and back players.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href="/partners" className={cn(buttonVariants({ size: 'lg' }))}>
          Open Partner Program
        </Link>
        <Link href="/crowdfund" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}>
          Back a player
        </Link>
      </div>
    </section>
  )
}

export function AppShell({
  children,
  viewer,
  staff,
  walletCents,
  membershipStatus,
}: {
  children: React.ReactNode
  viewer: ShellViewer | null
  staff: boolean
  walletCents: number | null
  membershipStatus: MembershipStatus | null
}) {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const expired = membershipStatus === 'EXPIRED'
  const fanMode = membershipStatus === 'FAN_MODE'
  const redirectToBilling = expired && !matches(pathname, OPEN_WHEN_EXPIRED)
  const fanLocked = fanMode && matches(pathname, FAN_MODE_LOCKED)

  useEffect(() => {
    if (redirectToBilling) router.replace('/partners')
  }, [redirectToBilling, router])

  const shell = (
    <div className="flex min-h-dvh flex-col">
      <CosmicHeader viewer={viewer ? { userId: viewer.userId, tag: viewer.tag, avatar: viewer.avatar } : null} staff={staff} walletCents={walletCents} fanMode={fanMode} />
      <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
        {viewer ? (
          <div className="mx-auto max-w-7xl">
            <BackingAlerts />
          </div>
        ) : null}
        {redirectToBilling ? (
          <p role="status" className="py-16 text-center text-muted-foreground">
            Your free tier has ended. Taking you to the Partner Program…
          </p>
        ) : fanLocked ? (
          <FanModeLock />
        ) : (
          children
        )}
      </main>
      <SiteFooter />
      {viewer ? <PoliciesAgreementModal /> : null}
      {viewer ? <ReciprocityModal /> : null}
      {viewer && !expired && !fanMode ? <QuotaPopup /> : null}
    </div>
  )

  // Friend FaceTime lives at the shell level so calls ring and stay alive on every signed-in page.
  return viewer ? (
    <FaceTimeProvider viewer={{ userId: viewer.userId, tag: viewer.tag, avatar: viewer.avatar }}>{shell}</FaceTimeProvider>
  ) : (
    shell
  )
}
