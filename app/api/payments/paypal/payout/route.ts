import { readJson, requireCompetitiveUser, respond } from '@/lib/fintech/http'
import { linkPaypalEmail, requestWithdrawal } from '@/lib/fintech/paypal'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Withdraws wallet winnings to the player's linked PayPal account. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await readJson(request)
    return requestWithdrawal(user, body.amount)
  })
}

/** Links the PayPal email that receives payouts. Requires the current password. */
export async function PUT(request: Request) {
  return respond(async () => {
    const user = await requireCompetitiveUser()
    const body = await readJson(request)
    return linkPaypalEmail(user, body.email, body.password)
  })
}
