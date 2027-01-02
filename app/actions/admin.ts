'use server'

import { revalidatePath } from 'next/cache'
import { logAudit, updateAudit } from '@/lib/audit'
import { clearFeatured, featureMatch } from '@/lib/broadcast'
import { grantCloutbucks } from '@/lib/fintech/admin-grant'
import { closeLounge } from '@/lib/lounges'
import { createPayoutEntry, reviewPayout, runPayouts } from '@/lib/payouts'
import { clearChampionshipHolder, setChampionshipHolder } from '@/lib/social/awards'
import { AWARD_BY_KEY } from '@/lib/trophies'
import { STAFF_ROLES, requireStaffRole, setStaffRoles } from '@/lib/roles'
import { setMatchStatus } from '@/lib/scheduled-matches'
import { HttpError, requireUser } from '@/lib/session'

export type AdminState = { error?: string; ok?: boolean; message?: string }

function fail(error: unknown): AdminState {
  if (error instanceof HttpError) return { error: error.message }
  console.error('[admin] unexpected failure', error)
  return { error: 'Something went wrong. Please try again.' }
}

async function run(work: () => Promise<string | void>, paths: string[]): Promise<AdminState> {
  try {
    const message = await work()
    for (const path of paths) revalidatePath(path)
    revalidatePath('/', 'layout')
    return { ok: true, message: message ?? undefined }
  } catch (error) {
    return fail(error)
  }
}

export const featureMatchAction = async (matchId: string) =>
  run(async () => featureMatch(await requireUser(), String(matchId)), ['/admin/broadcast'])

export const clearFeaturedAction = async () => run(async () => clearFeatured(await requireUser()), ['/admin/broadcast'])

export const closeLoungeAdminAction = async (id: string) =>
  run(async () => {
    const user = await requireUser()
    await requireStaffRole(user, 'moderation')
    await closeLounge(user, String(id))
    await logAudit(user, 'lounge.close', { id })
  }, ['/admin/moderation', '/lounges'])

export const setMatchStatusAdminAction = async (matchId: string, status: string) =>
  run(async () => {
    const user = await requireUser()
    await requireStaffRole(user, 'moderation')
    await setMatchStatus(user, String(matchId), String(status))
    await logAudit(user, 'match.status', { matchId, status })
  }, ['/admin/moderation', '/crowdfund', '/matches'])

export async function grantCloutbucksAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  return run(async () => {
    const result = await grantCloutbucks(await requireUser(), {
      email: formData.get('email'),
      amount: formData.get('amount'),
      requestId: formData.get('requestId'),
      note: formData.get('note'),
    })
    const given = (result.units / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
    const balance = (result.balanceUnits / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
    return result.alreadyApplied
      ? `That grant to ${result.email} was already applied. Balance: ${balance} CloutBucks.`
      : `Gave ${given} CloutBucks to ${result.name} (${result.email}). Balance: ${balance}.`
  }, ['/admin/users'])
}

export async function setStaffAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const roles = formData.getAll('roles').filter((r): r is string => typeof r === 'string' && STAFF_ROLES.some((s) => s === r))
  return run(async () => {
    await setStaffRoles(await requireUser(), formData.get('email'), roles)
    return roles.length ? 'Roles saved.' : 'Staff access removed.'
  }, ['/admin/staff'])
}

export async function createPayoutAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  return run(async () => {
    await createPayoutEntry(await requireUser(), {
      tag: formData.get('tag'),
      amount: formData.get('amount'),
      note: formData.get('note'),
    })
    return 'Payout queued for review.'
  }, ['/admin/payouts'])
}

export const reviewPayoutAction = async (id: string, to: 'approved' | 'failed' | 'sent') =>
  run(async () => {
    if (to !== 'approved' && to !== 'failed' && to !== 'sent') throw new HttpError(400, 'Invalid request.')
    await reviewPayout(await requireUser(), String(id), to)
  }, ['/admin/payouts'])

export const runPayoutsAction = async () =>
  run(async () => {
    await requireStaffRole(await requireUser(), 'super')
    const result = await runPayouts()
    if (result.skipped) throw new HttpError(503, result.skipped)
    return `${result.submitted} sent through Stripe Connect, ${result.held} held (Stripe onboarding or payout setup incomplete).`
  }, ['/admin/payouts'])

export async function setChampionshipHolderAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  return run(async () => {
    const user = await requireUser()
    await requireStaffRole(user, 'super')
    const awardKey = String(formData.get('awardKey') ?? '')
    const holder = await setChampionshipHolder(awardKey, String(formData.get('gamertag') ?? ''))
    await logAudit(user, 'trophy.holder.set', { awardKey, gamertag: holder })
    return `${holder} is now the holder of ${AWARD_BY_KEY[awardKey as keyof typeof AWARD_BY_KEY]?.name ?? awardKey}.`
  }, ['/admin/trophies', '/trophy-case', '/'])
}

export const clearChampionshipHolderAction = async (awardKey: string): Promise<AdminState> =>
  run(async () => {
    const user = await requireUser()
    await requireStaffRole(user, 'super')
    await clearChampionshipHolder(String(awardKey))
    await logAudit(user, 'trophy.holder.clear', { awardKey })
    return `${AWARD_BY_KEY[awardKey as keyof typeof AWARD_BY_KEY]?.name ?? awardKey} is now unclaimed.`
  }, ['/admin/trophies', '/trophy-case', '/'])

export async function updateAuditEntryAction(id: string, _prev: AdminState, formData: FormData): Promise<AdminState> {
  return run(async () => {
    const user = await requireUser()
    await requireStaffRole(user, 'super')
    const { previousNote } = await updateAudit(user, String(id), { note: String(formData.get('note') ?? '') })
    await logAudit(user, 'audit.edit', { entryId: id, previousNote })
    return 'Admin note saved.'
  }, ['/admin'])
}
