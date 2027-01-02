import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ChampionshipHolderForm } from '@/components/admin/championship-holder-form'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { hasStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'
import { CHAMPIONSHIP_KEYS, listChampionshipHolders } from '@/lib/social/awards'
import { AWARD_BY_KEY } from '@/lib/trophies'

export const metadata: Metadata = { title: 'Trophy holders' }
export const dynamic = 'force-dynamic'

export default async function AdminTrophiesPage() {
  const user = await getSessionUser()
  if (!user) redirect('/admin/sign-in?next=/admin/trophies')
  if (!(await hasStaffRole(user, 'super'))) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title="Super admin access required" description="Only super admins can set championship holders." />
      </div>
    )
  }

  const holders = await listChampionshipHolders()

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Admin"
        title="Trophy holders"
        description="Set or clear the current holder of each championship award. The trophy case shows the holder live. Setting a holder also adds the award to that player's profile."
      />
      <Panel
        title="Championship holders"
        description="Type the player's exact gamertag (their username). The holder appears in the trophy case and the Hall of Inductees stays separate for milestone plaques."
      >
        <ul className="flex flex-col divide-y divide-border">
          {CHAMPIONSHIP_KEYS.map((key) => {
            const def = AWARD_BY_KEY[key]
            const holder = holders[key]
            return (
              <li key={key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold">{def.name}</h3>
                    <p className="text-xs text-muted-foreground">{def.criteria}</p>
                  </div>
                  <p className="text-xs">
                    {holder ? (
                      <span className="font-semibold text-gold">
                        Held by {holder.gamertag} · since{' '}
                        {new Date(holder.awardedAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Unclaimed</span>
                    )}
                  </p>
                </div>
                <ChampionshipHolderForm awardKey={key} awardName={def.name} holder={holder?.gamertag ?? null} />
              </li>
            )
          })}
        </ul>
      </Panel>
    </div>
  )
}
