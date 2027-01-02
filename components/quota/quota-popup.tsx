'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Star, X } from 'lucide-react'
import { DockItem } from '@/components/floating-dock'
import { useActivityState } from '@/hooks/use-activity-state'
import { useQuota } from '@/hooks/use-quota'
import { QUOTA_TOTAL_CENTS, QUOTA_UNIQUE_PLAYERS } from '@/lib/tiers'

const SNOOZE_KEY = 'dg-quota-snooze-until'
const FIRST_DELAY_MS = 20_000
const SNOOZE_MS = 10 * 60_000
const QUIET_ROUTES = ['/partners', '/billing', '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/onboarding', '/admin']

/**
 * Non-blocking reminder that reappears every few minutes while today's mandatory backing is unfinished.
 * It never shows during a match, a broadcast or the matchmaking queue, never for Fan Mode, and never once
 * the quota is complete.
 */
export function QuotaPopup() {
  const pathname = usePathname() ?? ''
  const activity = useActivityState()
  const { quota } = useQuota()
  const [visible, setVisible] = useState(false)
  const [snoozeTick, setSnoozeTick] = useState(0)

  const quiet = QUIET_ROUTES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const eligible = !!quota && quota.quotaApplies && !quota.isDailyQuotaComplete && activity === 'IDLE' && !quiet

  useEffect(() => {
    if (!eligible) return
    const until = Number(sessionStorage.getItem(SNOOZE_KEY) ?? 0)
    const wait = Math.max(FIRST_DELAY_MS, until - Date.now())
    const timer = window.setTimeout(() => setVisible(true), wait)
    return () => {
      window.clearTimeout(timer)
      setVisible(false)
    }
  }, [eligible, snoozeTick])

  if (!eligible || !visible || !quota) return null

  const snooze = () => {
    sessionStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS))
    setVisible(false)
    setSnoozeTick((n) => n + 1)
  }

  const needsHigher = quota.higherTierRequired && !quota.higherTierComplete
  const total = QUOTA_TOTAL_CENTS / 100

  return (
    <DockItem order={2}>
    <aside
      role="status"
      aria-live="polite"
      aria-label="Daily backing reminder"
      className="flex w-full flex-col gap-3 rounded-2xl border border-primary/40 bg-card/95 p-4 shadow-xl backdrop-blur-md"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Star className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">Daily backing is still open</p>
          <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
            {quota.uniquePlayersBackedToday} / {QUOTA_UNIQUE_PLAYERS} players · ${quota.totalDollarsBackedToday.toFixed(2)} / ${total.toFixed(2)} backed.
            {needsHigher ? ' You also owe one higher-tier player today.' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={snooze}
          aria-label="Remind me later"
          className="-mt-1 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {needsHigher ? (
          <Link
            href="/matchmaking?higher=1"
            onClick={snooze}
            className="flex h-11 min-w-40 flex-1 items-center justify-center rounded-lg bg-primary px-3 text-center text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Back a higher-tier player
          </Link>
        ) : null}
        <Link
          href="/crowdfund"
          onClick={snooze}
          className="flex h-11 min-w-40 flex-1 items-center justify-center rounded-lg border border-border px-3 text-center text-sm font-semibold hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Browse matches to back
        </Link>
      </div>
    </aside>
    </DockItem>
  )
}
