import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Award, Lock, Mail, Trophy } from 'lucide-react'
import { PageHeader } from '@/components/panel'
import { HallOfInductees } from '@/components/trophy/hall-of-inductees'
import { TrophyViewer } from '@/components/trophy/trophy-viewer'
import type { TrophyKind } from '@/components/trophy/trophy-models'
import { getSessionUser } from '@/lib/session'
import { listChampionshipHolders, listPlaqueInductees, syncAndListAwards } from '@/lib/social/awards'
import { tagOf } from '@/lib/social/names'
import { getPlayerSummary } from '@/lib/stats'
import { AWARDS, type AwardDef, type AwardKey } from '@/lib/trophies'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Trophy Case' }
export const dynamic = 'force-dynamic'

const KIND_BY_AWARD: Record<AwardKey, TrophyKind> = {
  world_championship_ring: 'ring',
  world_championship_mvp: 'mvp',
  rookie_of_the_year: 'rookie',
  silver_nova_plaque: 'silver',
  supernova_gold_plaque: 'gold',
}

function AwardCard({
  award,
  earnedAt,
  tag,
  wins,
  holder,
}: {
  award: AwardDef
  earnedAt: string | null
  tag: string
  wins: number
  holder: string | null
}) {
  const earned = Boolean(earnedAt)
  const isPlaque = award.section === 'milestone'
  return (
    <li
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-4',
        earned ? 'border-gold/40 bg-gold/10 shadow-[0_0_30px_-12px] shadow-gold' : 'border-border bg-card',
      )}
    >
      <TrophyViewer kind={KIND_BY_AWARD[award.key]} holder={holder} label={award.name} />
      <div className="flex items-center gap-3">
        <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', earned ? 'bg-gold/20 text-gold' : 'bg-white/5 text-muted-foreground')}>
          {earned ? <Trophy className="size-5" aria-hidden="true" /> : <Lock className="size-4" aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <h3 className="font-semibold text-balance">{award.name}</h3>
          <p className="text-xs text-muted-foreground">{earned ? `Unlocked ${new Date(earnedAt!).toLocaleDateString('en-US', { dateStyle: 'medium' })}` : 'Locked'}</p>
        </div>
      </div>
      <p className="text-sm text-pretty text-muted-foreground">{award.blurb}</p>
      <p className="text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">How to earn:</span> {award.criteria}
        {award.autoWins && !earned ? ` (${Math.min(wins, award.autoWins)}/${award.autoWins} wins)` : ''}
      </p>
      {isPlaque ? (
        <p className="flex items-center gap-2 rounded-lg border border-border bg-black/30 px-3 py-2 text-xs text-foreground">
          <Mail className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
          {award.autoWins} Verified Match Wins — Physical Plaque Mailed to Winner
        </p>
      ) : (
        <p className="rounded-lg border border-border bg-black/30 px-3 py-2 text-center font-display text-xs tracking-wide text-gold">
          CURRENT HOLDER: {holder ?? 'UNCLAIMED'}
        </p>
      )}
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
  const [earned, tag, holders] = await Promise.all([
    syncAndListAwards(user.id, summary.wins),
    tagOf(user.id, user.name),
    listChampionshipHolders(),
  ])
  const inductees = await listPlaqueInductees()
  const earnedAt = new Map(earned.map((e) => [e.key, e.awardedAt]))

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <PageHeader
        eyebrow="Awards"
        title="Trophy Case"
        description="Spin every award a full 360 degrees. Championship hardware is engraved with its current holder, and milestone plaques are mailed to the winner."
      />
      {(['milestone', 'championship'] as const).map((section) => (
        <section key={section} aria-labelledby={`${section}-title`} className="flex flex-col gap-4">
          <h2 id={`${section}-title`} className="flex items-center gap-2 text-lg font-semibold">
            <Award className="size-5 text-accent" aria-hidden="true" />
            {section === 'championship' ? 'Digital championship hardware' : 'Physical milestone plaques'}
          </h2>
          <ul className={cn('grid gap-4 md:grid-cols-2', section === 'championship' && 'xl:grid-cols-3')}>
            {AWARDS.filter((a) => a.section === section).map((a) => (
              <AwardCard
                key={a.key}
                award={a}
                earnedAt={earnedAt.get(a.key) ?? null}
                tag={tag}
                wins={summary.wins}
                holder={holders[a.key]?.gamertag ?? null}
              />
            ))}
          </ul>
          {section === 'milestone' ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
              <h3 className="text-base font-semibold">Hall of Inductees</h3>
              <p className="text-sm text-muted-foreground">Every player who has earned a Silver Nova or Supernova Gold plaque.</p>
              <HallOfInductees inductees={inductees} />
            </div>
          ) : null}
        </section>
      ))}
    </div>
  )
}
