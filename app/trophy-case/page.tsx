import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import TrophyCase, { type TrophyAward } from '@/components/TrophyCase'
import { HallOfInductees } from '@/components/trophy/hall-of-inductees'
import { getSessionUser } from '@/lib/session'
import { listPlaqueInductees, syncAndListAwards } from '@/lib/social/awards'
import { tagOf } from '@/lib/social/names'
import { getPlayerSummary } from '@/lib/stats'
import { AWARD_BY_KEY, type AwardKey } from '@/lib/trophies'

export const metadata: Metadata = { title: 'Trophy Case' }
export const dynamic = 'force-dynamic'

/** How each database award key is drawn in the trophy case. */
const TROPHY_STYLE: Record<AwardKey, Pick<TrophyAward, 'category' | 'tier'>> = {
  world_championship_ring: { category: 'ring' },
  world_championship_mvp: { category: 'mvp' },
  rookie_of_the_year: { category: 'rookie' },
  silver_nova_plaque: { category: 'plaque', tier: 'silver' },
  supernova_gold_plaque: { category: 'plaque', tier: 'gold' },
}

export default async function TrophyCasePage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/trophy-case')
  const summary = await getPlayerSummary(user.id)
  const [earned, tag] = await Promise.all([
    syncAndListAwards(user.id, summary.wins),
    tagOf(user.id, user.name),
  ])
  const inductees = await listPlaqueInductees()

  // Only verified, database-backed awards: row in user_awards -> award definition -> case layout.
  const verifiedAwards: TrophyAward[] = earned.flatMap((entry) => {
    const def = AWARD_BY_KEY[entry.key]
    if (!def) return []
    const style = TROPHY_STYLE[def.key]
    return [
      {
        id: def.key,
        name: def.name,
        description: def.blurb,
        category: style.category,
        tier: style.tier,
        earnedAt: entry.awardedAt,
        wins: def.autoWins !== undefined ? summary.wins : undefined,
      },
    ]
  })

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-3 py-6 sm:px-6">
      <TrophyCase ownerName={tag} awards={verifiedAwards} />
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-sm font-semibold tracking-[0.25em] text-cyan-200 uppercase">Hall of Inductees</h2>
        <p className="text-sm text-muted-foreground">Every player who has earned a Silver Nova or Supernova Gold plaque.</p>
        <HallOfInductees inductees={inductees} />
      </section>
    </div>
  )
}
