'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Check, Coins, Loader2 } from 'lucide-react'
import { buyPass } from '@/app/actions/passes'
import { PASSES, formatCb, type PassId } from '@/lib/pass-catalog'
import { cn } from '@/lib/utils'

/** The custom checkout button: pays for a pass straight from the CloutBucks wallet. */
export function PassBuyButton({ passId, label, className }: { passId: PassId; label: string; className?: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<{ message: string; needsCloutBucks: boolean } | null>(null)
  const [done, setDone] = useState<string | null>(null)

  function buy() {
    setError(null)
    startTransition(async () => {
      const result = await buyPass(passId)
      if ('error' in result) {
        setError({ message: result.error, needsCloutBucks: Boolean(result.needsCloutBucks) })
        return
      }
      setDone(new Date(result.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
      router.refresh()
    })
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <button type="button" onClick={buy} disabled={pending || Boolean(done)} aria-busy={pending} className="ps-btn w-full justify-between gap-3 px-5">
        <span className="flex items-center gap-2">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : done ? <Check className="size-4" aria-hidden /> : <Coins className="size-4" aria-hidden />}
          {pending ? 'Paying with CloutBucks' : done ? `Active until ${done}` : label}
        </span>
        {done ? null : <span className="tabular-nums">{formatCb(PASSES[passId].costCb)}</span>}
      </button>
      {error ? (
        <p role="alert" className="text-center text-sm text-destructive">
          {error.message}{' '}
          {error.needsCloutBucks ? (
            <Link href="/wallet" className="font-medium underline underline-offset-2">
              Open wallet
            </Link>
          ) : null}
        </p>
      ) : (
        <p className="text-center text-xs text-muted-foreground">Paid from your CloutBucks wallet</p>
      )}
    </div>
  )
}
