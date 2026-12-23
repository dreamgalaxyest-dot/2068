import type { Metadata } from 'next'
import Link from 'next/link'
import { Trophy } from 'lucide-react'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { RankBadge } from '@/components/rank-badge'
import { rankTiers } from '@/lib/data'
import { getLeaderboard } from '@/lib/stats'
import { getViewer } from '@/lib/viewer'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: '7-Tier Leaderboards',
  description: 'The top ranked Dream Galaxy EST players across all seven rank tiers.',
}

export default async function LeaderboardsPage() {
  const [viewer, leaderboard] = await Promise.all([getViewer().catch(() => null), getLeaderboard(50)])

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        eyebrow="Rank portal"
        title="7-Tier Leaderboards"
        description="Skill and backer points combine into one rating. Climb from Bronze to Supernova with every verified result."
      />

      <ol aria-label="Rank tiers" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {rankTiers.map((t) => (
          <li key={t.tier} className="glass-card glass-spot flex flex-col items-start gap-2 rounded-xl p-3">
            <RankBadge tier={t.tier} />
            <span className="text-xs text-muted-foreground tabular-nums">{t.min.toLocaleString('en-US')}+ pts</span>
          </li>
        ))}
      </ol>

      <Panel title="Top players" description="Ranked by total points. Players appear after their first verified match.">
        {leaderboard.length === 0 ? (
          <EmptyState icon={Trophy} title="No ranked players yet" description="Play a verified match to claim the first spot." />
        ) : (
          <ol className="flex flex-col gap-2">
            {leaderboard.map((p, i) => (
              <li
                key={p.userId}
                className={cn(
                  'flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3',
                  viewer?.userId === p.userId && 'border-accent/60 bg-accent/10',
                )}
              >
                <span className="w-8 font-display text-lg font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.tag}</span>
                  {p.region ? <span className="block truncate text-xs text-muted-foreground">{p.region}</span> : null}
                </span>
                <RankBadge tier={p.rank} className="hidden sm:inline-flex" />
                <span className="font-display font-bold tabular-nums">{p.rating.toLocaleString('en-US')}</span>
              </li>
            ))}
          </ol>
        )}
        {!viewer ? (
          <p className="mt-4 text-sm text-muted-foreground">
            <Link href="/sign-in" className="font-semibold text-accent hover:underline">
              Sign in
            </Link>{' '}
            to see where you stand.
          </p>
        ) : null}
      </Panel>
    </div>
  )
}
