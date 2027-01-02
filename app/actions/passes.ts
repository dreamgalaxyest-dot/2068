'use server'

import { revalidatePath } from 'next/cache'
import { purchasePass } from '@/lib/passes'
import { getSessionUser, HttpError } from '@/lib/session'

export type BuyPassResult = { expiresAt: string } | { error: string; needsCloutBucks?: boolean }

export async function buyPass(passId: string): Promise<BuyPassResult> {
  try {
    const user = await getSessionUser()
    if (!user) return { error: 'Sign in to get a pass.' }
    const result = await purchasePass(user, passId)
    revalidatePath('/partners/activate')
    revalidatePath('/wallet')
    return result
  } catch (error) {
    if (error instanceof HttpError) return { error: error.message, needsCloutBucks: error.status === 402 }
    console.error('[passes] purchase failed', error)
    return { error: 'Could not complete the purchase. Your CloutBucks were not spent. Try again.' }
  }
}
