'use server'

import { createCheckout, isPlanId } from '@/lib/billing'
import { getSessionUser, HttpError } from '@/lib/session'

export async function startCheckoutSession(productId: string) {
  const user = await getSessionUser()
  if (!user) throw new HttpError(401, 'Sign in to start checkout.')
  if (!isPlanId(productId)) throw new HttpError(404, 'Choose the monthly or yearly membership plan.')
  const { clientSecret } = await createCheckout(user, productId)
  return clientSecret
}
