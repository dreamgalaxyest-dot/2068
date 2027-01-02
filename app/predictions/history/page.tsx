import type { Metadata } from 'next'
import Link from 'next/link'
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, Coins, Target, TrendingUp, XCircle } from 'lucide-react'
import { PageHeader } from '@/components/panel'
import { getPredictionHistory, parseHistoryStatus, type HistoryStatus } from '@/lib/predictions/engine'
import { getSessionUser } from '@/lib/session'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'My Prediction Pick History',
  description: 'Every Predictions for Clout pick you made, with results, SR and CloutBucks earned.',
}
export const dynamic = 'force-dynamic'

const STATUS_TABS: { id: HistoryStatus; label: string }[] = [
  { id: 'all', label: 'All picks' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'CORRECT', label: 'Correct' },
  { id: 'INCORRECT', label: 'Incorrect' },
]

const historyHref = (status: HistoryStatus, page = 1) => {
  const params = new URLSearchParams()
  if (status !== 'all') params.set('status', status)
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `/predictions/history?${qs}` : '/predictions/history'
}

export default async function PredictionHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Predictions for Clout"
        title="My Pick History"
        description="Every pick you made, newest first. The daily leaderboard resets at midnight UTC, but your record and all-time SR stay here."
      />
      {!user ? (
        <section className="glass-card flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-6">
          <p className="text-sm text-muted-foreground">Sign in to see your pick history and all-time prediction SR.</p>
          <Link href="/sign-in?next=/predictions/history" className="neon-btn">
            Sign in
          </Link>
        </section>
      ) : (
        <HistoryBody userId={user.id} page={Number(params.page) || 1} status={parseHistoryStatus(params.status)} />
      )}
    </div>
  )
}

async function HistoryBody({ userId, page, status }: { userId: string; page: number; status: HistoryStatus }) {
  const history = await getPredictionHistory(userId, { page, status })
  const summaryCards = [
    { label: 'All-time prediction SR', value: `+${history.sr} SR`, icon: TrendingUp },
    { label: 'All-time record', value: `${history.wins}W - ${history.losses}L`, icon: Target },
    { label: 'CloutBucks won', value: `+${history.cbWon.toLocaleString('en-US')} CB`, icon: Coins },
    { label: 'Picks waiting on a result', value: String(history.pending), icon: Clock },
  ]

  return (
    <>
      <section aria-label="All-time prediction totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="glass-card flex flex-col gap-1 rounded-2xl border border-border bg-card p-4">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5 text-accent" aria-hidden="true" />
              {label}
            </span>
            <span className="font-display text-2xl font-bold tabular-nums">{value}</span>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter picks by result">
        {STATUS_TABS.map((t) => (
          <Link
            key={t.id}
            href={historyHref(t.id)}
            role="tab"
            aria-selected={status === t.id}
            className={cn(
              'flex h-9 items-center rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              status === t.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {history.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          {status === 'all'
            ? 'No picks yet. Pick a winner on any game to start your history.'
            : 'No picks match this filter.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {history.items.map((p) => {
            const hasScore = p.gameStatus === 'FINAL' && p.awayScore !== null && p.homeScore !== null
            return (
              <li key={p.id} className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 font-semibold text-accent">{p.sport}</span>
                    <span>{p.day} UTC</span>
                    <span>{p.pickType === 'pre' ? 'Pre-game pick' : 'Live pick'}</span>
                  </span>
                  <span className="mt-1 block font-semibold">
                    {p.awayTeam} {hasScore ? p.awayScore : ''} at {p.homeTeam} {hasScore ? p.homeScore : ''}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Picked <strong className="text-foreground">{p.sideLabel}</strong> · {p.stakeCb.toLocaleString('en-US')} CB staked
                  </span>
                </span>
                <span
                  className={cn(
                    'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold',
                    p.status === 'CORRECT'
                      ? 'bg-success/20 text-success'
                      : p.status === 'INCORRECT'
                        ? 'bg-destructive/20 text-destructive'
                        : 'bg-secondary text-muted-foreground',
                  )}
                >
                  {p.status === 'CORRECT' ? (
                    <>
                      <CheckCircle2 className="size-3.5" aria-hidden="true" /> CORRECT · +{p.srAwarded} SR · +{p.cbAwarded} CB
                    </>
                  ) : p.status === 'INCORRECT' ? (
                    <>
                      <XCircle className="size-3.5" aria-hidden="true" /> INCORRECT · 0 pts
                    </>
                  ) : (
                    <>
                      <Clock className="size-3.5" aria-hidden="true" /> {p.gameStatus === 'IN_PROGRESS' ? 'LIVE' : 'PENDING'} · +{p.srReward} SR / +{p.cbReward} CB if correct
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {history.pageCount > 1 ? (
        <nav aria-label="Pick history pages" className="flex items-center justify-between gap-3 text-sm">
          {history.page > 1 ? (
            <Link href={historyHref(status, history.page - 1)} className="flex h-9 items-center gap-1 rounded-full border border-border px-4 font-semibold hover:text-foreground">
              <ChevronLeft className="size-4" aria-hidden="true" /> Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">
            Page {history.page} of {history.pageCount}
          </span>
          {history.page < history.pageCount ? (
            <Link href={historyHref(status, history.page + 1)} className="flex h-9 items-center gap-1 rounded-full border border-border px-4 font-semibold hover:text-foreground">
              Older <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}

      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <Link href="/predictions" className="text-accent hover:underline">
          Back to Predictions
        </Link>
        <Link href="/predictions/leaderboard?range=all" className="text-accent hover:underline">
          All-time SR leaderboard
        </Link>
      </div>
    </>
  )
}
