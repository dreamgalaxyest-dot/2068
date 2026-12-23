import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Award, Lock, Trophy } from 'lucide-react'
import { PageHeader } from '@/components/panel'
import { getSessionUser } from '@/lib/session'
import { syncAndListAwards } from '@/lib/social/awards'
import { tagOf } from '@/lib/social/names'
import { getPlayerSummary } from '@/lib/stats'
import { AWARDS, type AwardDef } from '@/lib/trophies'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Trophy Case' }
export const dynamic = 'force-dynamic'

function AwardCard({ award, earnedAt, tag, wins }: { award: AwardDef; earnedAt: string | null; tag: string; wins: number }) {
  const earned = Boolean(earnedAt)
  return (
    <li
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-5',
        earned ? 'border-gold/40 bg-gold/10 shadow-[0_0_30px_-12px] shadow-gold' : 'border-border bg-card opacity-80',
      )}
    >
      <div className="flex items-center gap-3">
        <span className={cn('flex size-12 items-center justify-center rounded-xl', earned ? 'bg-gold/20 text-gold' : 'bg-white/5 text-muted-foreground')}>
          {earned ? <Trophy className="size-6" aria-hidden="true" /> : <Lock className="size-5" aria-hidden="true" />}
        </span>
        <div>
          <h3 className="font-semibold text-balance">{award.name}</h3>
          <p className="text-xs text-muted-foreground">{earned ? `Earned ${new Date(earnedAt!).toLocaleDateString('en-US', { dateStyle: 'medium' })}` : 'Locked'}</p>
        </div>
      </div>
      <p className="text-sm text-pretty text-muted-foreground">{award.blurb}</p>
      <p className="text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">How to earn:</span> {award.criteria}
        {award.autoWins && !earned ? ` (${Math.min(wins, award.autoWins)}/${award.autoWins} wins)` : ''}
      </p>
      {earned && award.engraving ? (
        <p className="rounded-lg border border-gold/30 bg-black/30 px-3 py-2 text-center font-display text-xs tracking-wide text-gold">{award.engraving(tag)}</p>
      ) : null}
    </li>
  )
}

export default async function TrophyCasePage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/trophy-case')
  const summary = await getPlayerSummary(user.id)
  const [earned, tag] = await Promise.all([syncAndListAwards(user.id, summary.wins), tagOf(user.id, user.name)])
  const earnedAt = new Map(earned.map((e) => [e.key, e.awardedAt]))

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader eyebrow="Awards" title="Trophy Case" description="Every championship trophy and milestone plaque, with what it takes to earn it. Milestone plaques unlock automatically from verified wins." />
      {(['championship', 'milestone'] as const).map((section) => (
        <section key={section} aria-labelledby={`${section}-title`} className="flex flex-col gap-4">
          <h2 id={`${section}-title`} className="flex items-center gap-2 text-lg font-semibold">
            <Award className="size-5 text-accent" aria-hidden="true" />
            {section === 'championship' ? 'Championship awards' : 'Milestone plaques'}
          </h2>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {AWARDS.filter((a) => a.section === section).map((a) => (
              <AwardCard key={a.key} award={a} earnedAt={earnedAt.get(a.key) ?? null} tag={tag} wins={summary.wins} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
