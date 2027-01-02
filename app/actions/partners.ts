'use server'

import { revalidatePath } from 'next/cache'
import { logAudit } from '@/lib/audit'
import { acceptPartnerAgreement, reviewApplication, scheduleInterview, submitApplication } from '@/lib/partners'
import { requireStaffRole } from '@/lib/roles'
import { HttpError, requireUser } from '@/lib/session'

export type PartnerFormState = { error?: string; ok?: boolean; message?: string }
export type PartnerAdminAction = 'approve_interview' | 'pass_interview' | 'activate' | 'reject'

function fail(error: unknown): PartnerFormState {
  if (error instanceof HttpError) return { error: error.message }
  console.error('[partners] unexpected failure', error)
  return { error: 'Something went wrong. Please try again.' }
}

export async function submitPartnerAction(_prev: PartnerFormState, formData: FormData): Promise<PartnerFormState> {
  try {
    const user = await requireUser()
    await submitApplication(user, {
      handle: formData.get('handle'),
      email: formData.get('email'),
      platform: formData.get('platform'),
      channelUrl: formData.get('channelUrl'),
      avgViewers: formData.get('avgViewers'),
      followers: formData.get('followers'),
      weeklyHours: formData.get('weeklyHours'),
      screenshotUrl: formData.get('screenshotUrl'),
      primaryGames: formData.get('primaryGames'),
      pitch: formData.get('pitch'),
    })
    revalidatePath('/partners')
    revalidatePath('/partners/review')
    revalidatePath('/admin/partners')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function scheduleInterviewAction(_prev: PartnerFormState, formData: FormData): Promise<PartnerFormState> {
  try {
    const user = await requireUser()
    await scheduleInterview(user, {
      interviewAt: formData.get('interviewAt'),
      method: formData.get('method'),
      discordHandle: formData.get('discordHandle'),
    })
    revalidatePath('/partners/review')
    revalidatePath('/admin/partners')
    return { ok: true, message: 'Interview time saved.' }
  } catch (error) {
    return fail(error)
  }
}

export async function acceptAgreementAction(): Promise<PartnerFormState> {
  try {
    await acceptPartnerAgreement(await requireUser())
    revalidatePath('/partners/activate')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function reviewPartnerAction(
  userId: string,
  action: PartnerAdminAction,
  note?: string,
): Promise<PartnerFormState> {
  try {
    const actor = await requireUser()
    await requireStaffRole(actor, 'super')
    if (!['approve_interview', 'pass_interview', 'activate', 'reject'].includes(action)) {
      throw new HttpError(400, 'Invalid partner review action.')
    }
    await reviewApplication(actor, String(userId), action, note)
    await logAudit(actor, `partner.${action}`, { userId })
    revalidatePath('/admin/partners')
    revalidatePath('/partners')
    revalidatePath('/partners/review')
    revalidatePath('/partners/activate')
    return { ok: true, message: 'Partner application updated.' }
  } catch (error) {
    return fail(error)
  }
}
