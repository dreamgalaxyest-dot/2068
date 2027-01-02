import type { Metadata } from 'next'
import Image from 'next/image'
import { redirect } from 'next/navigation'
import { Coins, Gift, Wallet } from 'lucide-react'
import { PageHeader, Panel } from '@/components/panel'
import CloutBucksEconomyHub from '@/components/wallet/CloutBucksEconomyHub'
import { getWalletView } from '@/lib/arena/wallet-view'
import { pool } from '@/lib/db'
import { getSessionUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Wallet' }
export const dynamic = 'force-dynamic'

const cb = (amount: number) => amount.toLocaleString('en-US', { maximumFractionDigits: 2 })
const KIND_LABEL: Record<string, string> = {
  wager_lock: 'Wager escrowed',
  wager_refund: 'Wager refunded',
  wager_win: 'Wager won',
  gift_sent: 'Gift sent',
  gift_received: 'Gift received',
  pass_purchase: 'DG Platform Pass',
}

async function ledger(userId: string) {
  try {
    const { rows } = await pool.query<{ id: string; kind: string; delta: string; note: string; created_at: Date }>(
      `select id::text, kind, delta::text, note, created_at from cloutbucks_ledger where user_id = $1 order by id desc limit 50`,
      [userId],
    )
    return rows
  } catch {
    return []
  }
}

export default async function WalletPage() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in?next=/wallet')
  const [wallet, rows] = await Promise.all([getWalletView(user.id), ledger(user.id)])

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="Wallet"
        title="CloutBucks"
        description="CloutBucks are 100% free to earn through activity. They have no cash value, cannot be purchased with real money, and cannot be cashed out."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-primary/40 bg-primary/10 p-5">
          <Coins className="mb-2 size-5 text-primary" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">Available CloutBucks</p>
          <p className="text-2xl font-semibold tabular-nums">{cb((wallet?.cloutbucksCents ?? 0) / 100)} CB</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <Wallet className="mb-2 size-5 text-accent" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">Escrow wallet</p>
          <p className="text-2xl font-semibold tabular-nums">{cb(wallet?.escrowCloutbucks ?? 0)} CB</p>
        </div>
      </div>

      <Panel title="Free to earn, never for sale" description="Earn CloutBucks by taking part in the community.">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Image
            src="/images/cloutbucks-coins.jpg"
            alt="Stack of CloutBucks coins"
            width={144}
            height={144}
            className="h-36 w-36 shrink-0 rounded-2xl border border-gold/30 object-cover"
          />
          <div className="flex flex-col gap-3 text-sm">
            <p className="font-semibold">CloutBucks are 100% free-to-earn through activity:</p>
            <ul className="grid gap-1.5 text-muted-foreground sm:grid-cols-2">
              <li>• Watching streams</li>
              <li>• Daily login streaks</li>
              <li>• Chatting in live rooms</li>
              <li>• Clipping moments</li>
              <li>• Winning matches</li>
            </ul>
            <p className="flex items-start gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-xs text-pretty text-muted-foreground">
              <Gift className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
              CloutBucks cannot be bought with real money and cannot be cashed out. Wagers are for status, rank
              progression and bragging rights only. 13+ can take part in free viewing and non-monetary CloutBucks status
              play; 18+ is required for Stripe payouts and 1099 Partner contracts.
            </p>
          </div>
        </div>
      </Panel>

      <CloutBucksEconomyHub userId={user.id} />

      <Panel title="CloutBucks activity">
        {rows.length ? (
          <ul className="divide-y divide-white/5">
            {rows.map((r) => {
              const delta = Number(r.delta) / 100
              return (
                <li key={r.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <span>
                    <span className="block font-medium">{KIND_LABEL[r.kind] ?? r.kind}</span>
                    <span className="text-xs text-muted-foreground">{r.created_at.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  </span>
                  <span className={delta >= 0 ? 'font-semibold text-success tabular-nums' : 'font-semibold text-muted-foreground tabular-nums'}>
                    {delta >= 0 ? '+' : ''}{delta.toLocaleString('en-US', { maximumFractionDigits: 2 })} CB
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No CloutBucks activity yet.</p>
        )}
      </Panel>
    </div>
  )
}
