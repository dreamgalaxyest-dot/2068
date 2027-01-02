import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AdminPartnerTable } from '@/components/partners/admin-partner-table'
import { EmptyState, PageHeader, Panel } from '@/components/panel'
import { activeSeatCount, listApplications } from '@/lib/partners'
import { MONTHLY_ROSTER_SEATS } from '@/lib/partner-catalog'
import { hasStaffRole } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Partner Review' }
export const dynamic = 'force-dynamic'

export default async function AdminPartnersPage() {
  const user = await getSessionUser()
  if (!user) redirect('/admin/sign-in?next=/admin/partners')
  if (!(await hasStaffRole(user, 'super'))) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title="Super admin access required" description="Only super admins can review partner applications." />
      </div>
    )
  }
  const [applications, seats] = await Promise.all([listApplications(), activeSeatCount()])

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Admin"
        title="Partner Review Dashboard"
        description={`Monthly roster: ${seats} of ${MONTHLY_ROSTER_SEATS} seats active. Approve paperwork, mark interviews passed, unlock Step 3 checkout and activate seats.`}
      />
      <Panel title="Applications" description="Metrics, analytics screenshot and one-click review actions.">
        <AdminPartnerTable applications={applications} />
      </Panel>
    </div>
  )
}
