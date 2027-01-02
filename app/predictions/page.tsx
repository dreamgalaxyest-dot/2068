import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader } from '@/components/panel'
import { DailyLeaders } from '@/components/predictions/daily-leaders'
import { PredictionsBoard } from '@/components/predictions/predictions-board'
import { getPredictionsBoardData } from '@/lib/predictions/engine'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = {
  title: 'Predictions for Clout',
  description: 'Free-to-earn real-world sports predictions with automatic grading and the daily SR leaderboard.',
}
export const dynamic = 'force-dynamic'

export default async function PredictionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [user, params] = await Promise.all([getSessionUser(), searchParams])
  const data = await getPredictionsBoardData(user?.id ?? null)
  const initialTab = params.tab === 'mine' ? 'mine' : 'all'

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Predictions for Clout"
        title="Predictions for Clout"
        description="Pick real sports winners from live ESPN scoreboards. Correct picks earn free CloutBucks and Prediction SR. Wrong picks get 0 points. Grading is fully automatic."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <PredictionsBoard
          games={data.games}
          myPicks={data.myPicks}
          balanceCb={data.balanceCb}
          signedIn={Boolean(user)}
          initialTab={initialTab}
        />
        <aside className="flex flex-col gap-4">
          <DailyLeaders limit={10} />
          <section className="glass-card flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
            <h2 className="font-display text-sm font-bold text-foreground">How scoring works</h2>
            <p>• Pre-game correct pick: +12 SR and 2x your CB stake (or +5 CB on a free 0 CB pick).</p>
            <p>• Live correct pick before the final-period cutoff: +6 SR and the same CB reward.</p>
            <p>• Incorrect pick: 0 CB and 0 SR, and the staked CB is deducted.</p>
            <p>• Picks lock at the final period cutoff or the moment a game reaches FINAL.</p>
            <p>• Scores, locks and grading run automatically from ESPN public scoreboards. No manual grading.</p>
          </section>
          <nav aria-label="Prediction record links" className="glass-card flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-sm font-semibold">
            <Link href="/predictions/history" className="text-accent hover:underline">
              My pick history
            </Link>
            <Link href="/predictions/leaderboard?range=weekly" className="text-accent hover:underline">
              Weekly &amp; all-time SR leaderboards
            </Link>
          </nav>
        </aside>
      </div>
    </div>
  )
}
