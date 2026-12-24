'use client'

import Link from 'next/link'
import { CheckCircle2, Circle } from 'lucide-react'
import { useQuota } from '@/hooks/use-quota'
import { QUOTA_TOTAL_CENTS, QUOTA_UNIQUE_PLAYERS } from '@/lib/tiers'
import { cn } from '@/lib/utils'

function Row({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className={cn('flex items-start gap-2 text-sm', done ? 'text-success' : 'text-foreground')}>
      {done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  )
}

/**
 * The "Daily Backing Quota" checklist. Renders nothing for signed-out visitors and Fan Mode users,
 * who have no mandatory quota. `tone="dark"` is for use on top of a live video.
 */
export function DailyQuotaTracker({
  className,
  tone = 'default',
  onFindHigherTier,
  higherTierHref = '/matchmaking?higher=1',
}: {
  className?: string
  tone?: 'default' | 'dark'
  /** Replaces the default link, e.g. to apply the hub's tier filter in place. */
  onFindHigherTier?: () => void
  higherTierHref?: string
}) {
  const { quota } = useQuota()
  if (!quota || !quota.quotaApplies) return null

  const target = QUOTA_TOTAL_CENTS / 100
  const players = Math.min(quota.uniquePlayersBackedToday, QUOTA_UNIQUE_PLAYERS)
  const dollars = Math.min(quota.totalDollarsBackedToday, target)
  const playersDone = quota.uniquePlayersBackedToday >= QUOTA_UNIQUE_PLAYERS
  const dollarsDone = quota.totalDollarsBackedToday >= target
  const findClass = 'mt-1.5 inline-flex h-8 items-center rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

  return (
    <section
      aria-label="Daily Backing Quota"
      className={cn(
        'flex flex-col gap-3 rounded-xl border p-4',
        quota.isDailyQuotaComplete ? 'border-success/40 bg-success/10' : tone === 'dark' ? 'border-white/20 bg-black/55 text-white backdrop-blur-md' : 'border-border bg-secondary/30',
        className,
      )}
    >
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-bold">Daily Backing Quota</h2>
        <span className={cn('text-xs', tone === 'dark' ? 'text-white/70' : 'text-muted-foreground')}>Resets at midnight</span>
      </header>

      {quota.isDailyQuotaComplete ? (
        <p className="flex items-center gap-2 text-sm font-bold text-success">
          <CheckCircle2 className="size-5 shrink-0" aria-hidden />
          Daily Backing Complete — You Are Free
        </p>
      ) : null}

      <ul className="flex flex-col gap-2.5">
        <Row done={quota.volumeComplete}>
          <p className="font-medium">Back 25 players or $25.00</p>
          <p className={cn('tabular-nums', playersDone ? 'text-success' : tone === 'dark' ? 'text-white/75' : 'text-muted-foreground')}>
            {players} / {QUOTA_UNIQUE_PLAYERS} Players
          </p>
          <p className={cn('tabular-nums', dollarsDone ? 'text-success' : tone === 'dark' ? 'text-white/75' : 'text-muted-foreground')}>
            ${dollars.toFixed(2)} / ${target.toFixed(2)} Backed
          </p>
        </Row>

        {quota.higherTierRequired ? (
          <Row done={quota.higherTierComplete}>
            <p className="font-medium tabular-nums">
              {quota.higherTierComplete
                ? 'Higher-Tier Back: 1 / 1 Complete'
                : 'Higher-Tier Back: 0 / 1 Required Today'}
            </p>
            {!quota.higherTierComplete ? (
              onFindHigherTier ? (
                <button type="button" onClick={onFindHigherTier} className={findClass}>
                  Find Higher-Tier Players
                </button>
              ) : (
                <Link href={higherTierHref} className={findClass}>
                  Find Higher-Tier Players
                </Link>
              )
            ) : null}
          </Row>
        ) : null}
      </ul>
    </section>
  )
}
