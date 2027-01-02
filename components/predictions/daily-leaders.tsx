import Image from 'next/image'
import Link from 'next/link'
import { Crown, Trophy } from 'lucide-react'
import { getDailyLeaders, type DailyLeader } from '@/lib/predictions/engine'
import { cn } from '@/lib/utils'
import { AutoRefresh } from '@/components/predictions/auto-refresh'

const MEDAL: Record<number, string> = {
  1: 'border-gold/60 bg-gold/10 text-gold',
  2: 'border-slate-300/50 bg-slate-300/10 text-slate-200',
  3: 'border-amber-600/50 bg-amber-700/10 text-amber-500',
}

/** Ranked SR leader rows. Shared by the home widget and the full leaderboard page. */
export function LeaderRows({ leaders, emptyText }: { leaders: DailyLeader[]; emptyText?: string }) {
  if (!leaders.length) {
    return <p className="text-sm text-muted-foreground">{emptyText ?? 'No graded predictions yet today. Be the first oracle.'}</p>
  }
  return (
    <ol className="flex flex-col gap-2">
      {leaders.map((l) => (
        <li
          key={l.userId}
          className={cn(
            'flex items-center gap-3 rounded-xl border px-3 py-2 text-sm',
            l.rank <= 3 ? MEDAL[l.rank] : 'border-border bg-secondary/30',
          )}
        >
          <span className="flex w-8 shrink-0 items-center justify-center gap-1 font-display font-bold tabular-nums">
            {l.rank <= 3 ? <Crown className="size-4" aria-hidden="true" /> : null}
            #{l.rank}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate font-semibold text-foreground">{l.tag}</span>
              <span className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                {l.tier}
              </span>
            </span>
            <span className="block text-xs text-muted-foreground">
              {l.wins}W - {l.losses}L
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-display text-base font-bold text-gold tabular-nums">+{l.sr} SR</span>
            {l.rank === 1 ? (
              <span className="block text-[10px] font-bold tracking-wide text-accent uppercase">Daily Clout Oracle</span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Daily Top Predictors (SR Earned Today) widget. Used on /predictions and the homepage. */
export async function DailyLeaders({ limit = 5, showCoin = true }: { limit?: number; showCoin?: boolean }) {
  const leaders = await getDailyLeaders(limit)
  return (
    <section
      aria-labelledby="daily-sr-leaders"
      className="glass-card flex flex-col gap-4 rounded-2xl border border-gold/30 bg-card p-5"
    >
      <AutoRefresh />
      <header className="flex items-start gap-3">
        {showCoin ? (
          <Image
            src="/images/cloutbucks-coins.jpg"
            alt=""
            width={48}
            height={48}
            className="size-12 shrink-0 rounded-xl border border-gold/30 object-cover"
          />
        ) : (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-gold">
            <Trophy className="size-5" aria-hidden="true" />
          </span>
        )}
        <div>
          <h2 id="daily-sr-leaders" className="font-display text-lg font-bold text-balance">
            Today&apos;s SR Leaders
          </h2>
          <p className="text-xs text-muted-foreground">
            Daily Top Predictors (SR Earned Today) · resets every 24 hours at midnight UTC
          </p>
        </div>
      </header>
      <LeaderRows leaders={leaders} />
      <p className="text-[11px] text-muted-foreground">
        #1 earns the <strong className="text-accent">DAILY CLOUT ORACLE</strong> badge in live stream chat for the next 24 hours.
        Ranked by Skill Rating points earned today from sports predictions.
      </p>
      <div className="flex flex-wrap gap-3 text-xs font-semibold">
        <Link href="/predictions/leaderboard" className="text-accent hover:underline">
          Full SR leaderboards
        </Link>
        <Link href="/predictions/history" className="text-accent hover:underline">
          My pick history
        </Link>
      </div>
    </section>
  )
}
