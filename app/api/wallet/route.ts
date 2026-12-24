import { requireArenaUser, respond } from '@/lib/fintech/http'
import { getWalletSummary } from '@/lib/fintech/wallet'

export const dynamic = 'force-dynamic'

export async function GET() {
  return respond(async () => getWalletSummary(await requireArenaUser()))
}
