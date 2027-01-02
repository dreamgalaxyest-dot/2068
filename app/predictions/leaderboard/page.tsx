import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader } from '@/components/panel'
import { AutoRefresh } from '@/components/predictions/auto-refresh'
import { LeaderRows } from '@/components/predictions/daily-leaders'
import { getSrLeaders, parseSrBoardRange, SR_BOARD_RANGES, type SrBoardRange } from '@/lib/predictions/engine'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Prediction SR Leaderboards',
  description: 'Daily, weekly and all-time Skill Rating leaderboards for Predictions for Clout.',
}
export const dynamic = 'force-dynamic'

const RANGE_COPY: Record<SrBoardRange, { heading: string; note: string; empty: string }> = {
  daily: {
    heading: "Today's SR Leaders",
    note: 'SR earned today only. Resets every 24 hours at midnight UTC. #1 earns the DAILY CLOUT ORACLE badge in live stream chat for the next 24 hours.',
    empty: 'No graded predictions yet today. Be the first oracle.',
  },
  weekly: {
    heading: 'Last 7 Days SR Leaders',
    note: 'SR earned in the last 7 UTC days, today included. Each day still resets at midnight UTC, but this board keeps your week on record.',
    empty: 'No graded predictions in the last 7 days yet.',
  },
  all: {
    heading: 'All-Time SR Leaders',
    note: 'Every prediction SR point ever earned. This board never resets.',
    empty: 'No graded predictions yet. The first correct pick starts the all-time board.',
  },
}

export default async function PredictionLeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>
}) {
  const params = await searchParams
  const range = parseSrBoardRange(params.range)
  const leaders = await getSrLeaders(range, 50)
  const copy = RANGE_COPY[range]

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <AutoRefresh />
      <PageHeader
        eyebrow="Predictions for Clout"
        title="Prediction SR Leaderboards"
        description="Ranked by Skill Rating points earned from real-world sports predictions. Pick a range to see today, the last 7 days or all-time."
      />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Leaderboard range">
        {SR_BOARD_RANGES.map((r) => (
          <Link
            key={r.id}
            href={`/predictions/leaderboard?range=${r.id}`}
            role="tab"
            aria-selected={range === r.id}
            className={cn(
              'flex h-9 items-center rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              range === r.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground',
            )}
          >
            {r.label}
          </Link>
        ))}
      </div>
      <section
        aria-labelledby="sr-board"
        className="glass-card flex flex-col gap-4 rounded-2xl border border-gold/30 bg-card p-5"
      >
        <header>
          <h2 id="sr-board" className="font-display text-lg font-bold text-balance">
            {copy.heading}
          </h2>
          <p className="mt-1 text-xs text-pretty text-muted-foreground">{copy.note}</p>
        </header>
        <LeaderRows leaders={leaders} emptyText={copy.empty} />
      </section>
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <Link href="/predictions" className="text-accent hover:underline">
          Back to Predictions
        </Link>
        <Link href="/predictions/history" className="text-accent hover:underline">
          My pick history
        </Link>
      </div>
    </div>
  )
}
