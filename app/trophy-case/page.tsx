import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import TrophyCase, { type TrophyAward } from '@/components/TrophyCase'
import { HallOfInductees } from '@/components/trophy/hall-of-inductees'
import { getSessionUser } from '@/lib/session'
import { listChampionshipHolders, listPlaqueInductees, syncAndListAwards } from '@/lib/social/awards'
import { tagOf } from '@/lib/social/names'
import { getPlayerSummary } from '@/lib/stats'
import { AWARDS, AWARD_BY_KEY, type AwardKey } from '@/lib/trophies'

export const metadata: Metadata = { title: 'Trophy Case' }
export const dynamic = 'force-dynamic'

/** How each database award key is drawn in the trophy case. */
const TROPHY_STYLE: Record<AwardKey, Pick<TrophyAward, 'category' | 'tier'>> = {
  world_championship_cup: { category: 'championship' },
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
  const [earned, tag, inductees, holders] = await Promise.all([
    syncAndListAwards(user.id, summary.wins),
    tagOf(user.id, user.name),
    listPlaqueInductees(500),
    listChampionshipHolders(),
  ])
  const earnedByKey = new Map(earned.map((entry) => [entry.key, entry.awardedAt]))
  const inducteeCount = (key: AwardKey) => inductees.filter((i) => i.plaqueKey === key).length

  // Every award from the showcase is always shown. Its status is live: the current championship
  // holder comes from championship_holders, and earned badges come from the signed-in user's awards.
  const showcaseAwards: TrophyAward[] = AWARDS.flatMap((def) => {
    const style = TROPHY_STYLE[def.key]
    if (!style) return []
    const holder = holders[def.key]
    const earnedAt = earnedByKey.get(def.key)
    return [
      {
        id: def.key,
        name: def.name,
        description: def.blurb,
        category: style.category,
        tier: style.tier,
        earned: Boolean(earnedAt),
        earnedAt,
        holder: holder?.gamertag ?? null,
        holderSince: holder?.awardedAt,
        wins: def.autoWins !== undefined ? (earnedAt ? summary.wins : def.autoWins) : undefined,
        requirement: def.criteria,
        inductees: style.category === 'plaque' ? inducteeCount(def.key) : undefined,
      },
    ]
  })
  const earnedCount = showcaseAwards.filter((a) => a.earned).length
  const championshipDefs = AWARDS.filter((a) => a.section === 'championship')

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-3 py-6 sm:px-6">
      <TrophyCase ownerName={tag} awards={showcaseAwards} earnedCount={earnedCount} />

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-sm font-semibold tracking-[0.25em] text-cyan-200 uppercase">Live Championship Holders</h2>
        <p className="text-sm text-muted-foreground">
          Current holders of the World Championship Cup, Ring, MVP Trophy and Rookie of the Year.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {championshipDefs.map((def) => {
            const holder = holders[def.key]
            return (
              <li key={def.key} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/30 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{AWARD_BY_KEY[def.key].name}</span>
                  <span className="block text-xs text-muted-foreground">{def.criteria}</span>
                </span>
                <span className={holder ? 'shrink-0 text-right text-xs font-bold text-gold' : 'shrink-0 text-right text-xs font-semibold text-muted-foreground'}>
                  {holder ? holder.gamertag : 'Unclaimed'}
                  {holder ? (
                    <span className="block font-normal text-muted-foreground">
                      since {new Date(holder.awardedAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}
                    </span>
                  ) : null}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-sm font-semibold tracking-[0.25em] text-cyan-200 uppercase">Hall of Inductees</h2>
        <p className="text-sm text-muted-foreground">Every player who has earned a Silver Nova or Supernova Gold plaque.</p>
        <HallOfInductees inductees={inductees} />
      </section>
    </div>
  )
}
