import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Award, Lock, Mail, Trophy } from 'lucide-react'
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
    <li className="flex min-w-0 flex-col items-center">
      <div
        className={cn(
          'w-full rounded-t-2xl border border-b-0 border-cyan-300/20 bg-gradient-to-b from-[#0c1233]/80 to-transparent px-3 pt-3',
          earned ? 'drop-shadow-[0_0_28px_rgba(103,232,249,0.35)]' : 'opacity-80 saturate-50',
        )}
      >
        <TrophyViewer kind={KIND_BY_AWARD[award.key]} holder={holder} label={award.name} />
      </div>

      <div aria-hidden="true" className="relative -mt-1 h-6 w-[88%]">
        <div
          className={cn(
            'absolute inset-0 border border-cyan-300/60 bg-gradient-to-b from-[#16204d] to-[#070b1f] [clip-path:polygon(8%_0,92%_0,100%_100%,0_100%)]',
            earned && 'shadow-[0_0_24px_rgba(103,232,249,0.6)]',
          )}
        />
        <div className="absolute inset-x-6 top-1 h-px bg-gradient-to-r from-transparent via-cyan-300 to-transparent" />
      </div>

      <div
        className={cn(
          'mt-3 flex w-[92%] items-center justify-center gap-2 rounded-lg border bg-[#07102a]/90 px-3 py-2 text-center shadow-[inset_0_0_14px_rgba(103,232,249,0.15)]',
          earned ? 'border-cyan-300/70 text-cyan-100' : 'border-cyan-300/25 text-muted-foreground',
        )}
      >
        {earned ? <Trophy className="size-4 shrink-0 text-gold" aria-hidden="true" /> : <Lock className="size-3.5 shrink-0" aria-hidden="true" />}
        <h3 className="font-display text-sm font-bold tracking-wide text-balance uppercase">{award.name}</h3>
      </div>

      <div className="mt-3 flex w-[92%] flex-col gap-2 text-center">
        <p className="text-xs text-pretty text-muted-foreground">{award.blurb}</p>
        <p className="text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">How to earn:</span> {award.criteria}
          {award.autoWins && !earned ? ` (${Math.min(wins, award.autoWins)}/${award.autoWins} wins)` : ''}
        </p>
        {isPlaque ? (
          <p className="mx-auto flex items-center gap-1.5 text-[11px] text-cyan-200">
            <Mail className="size-3 shrink-0" aria-hidden="true" />
            {award.autoWins} verified wins, plaque mailed to winner
          </p>
        ) : (
          <p className="font-display text-[11px] tracking-widest text-gold">HOLDER: {holder ?? 'UNCLAIMED'}</p>
        )}
        {earned && award.engraving ? (
          <p className="font-display text-[11px] tracking-wide text-gold">{award.engraving(tag)}</p>
        ) : null}
        {earned ? (
          <p className="text-[11px] text-muted-foreground">Unlocked {new Date(earnedAt!).toLocaleDateString('en-US', { dateStyle: 'medium' })}</p>
        ) : null}
      </div>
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
      <header className="relative flex flex-col items-center gap-1 px-4 pt-6 pb-4 text-center">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent" />
        <h1 className="font-display text-2xl font-bold tracking-[0.2em] text-balance text-cyan-100 uppercase [text-shadow:0_0_18px_rgba(103,232,249,0.55)] sm:text-4xl">
          DreamGalaxyEst
        </h1>
        <p className="font-display text-xs tracking-[0.35em] text-cyan-300/80 uppercase sm:text-sm">Awards &amp; Accolades Showcase</p>
        <p className="mt-2 max-w-xl text-sm text-pretty text-muted-foreground">
          Spin every award a full 360 degrees. Championship hardware is engraved with its current holder, and milestone plaques are mailed to the winner.
        </p>
        <div aria-hidden="true" className="mt-3 h-px w-2/3 bg-gradient-to-r from-transparent via-cyan-300/50 to-transparent" />
      </header>
      {(['championship', 'milestone'] as const).map((section) => (
        <section key={section} aria-labelledby={`${section}-title`} className="flex flex-col gap-6">
          <h2 id={`${section}-title`} className="flex items-center justify-center gap-2 font-display text-sm font-semibold tracking-[0.25em] text-cyan-200 uppercase">
            <Award className="size-4 text-accent" aria-hidden="true" />
            {section === 'championship' ? 'Championship hardware' : 'Collector plaques'}
          </h2>
          <ul className={cn('grid grid-cols-1 gap-8 sm:grid-cols-2', section === 'championship' && 'xl:grid-cols-3')}>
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
