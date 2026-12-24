'use client'

import { useRef, useState, useTransition } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { ArrowRight, Coins, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

const POINTS_TO_CLOUTBUCKS = 2

const fieldClass =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm tabular-nums placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

function toPoints(raw: string): number {
  const n = Number(raw)
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}

export function CloutbucksConverter({ srPoints, brPoints, balance }: { srPoints: number; brPoints: number; balance: number }) {
  const router = useRouter()
  const [sr, setSr] = useState('')
  const [br, setBr] = useState('')
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [received, setReceived] = useState<number | null>(null)
  // Kept across failed attempts so a retry resumes the same conversion instead of spending twice.
  const requestId = useRef<string>(crypto.randomUUID())

  const availableSr = Math.floor(srPoints)
  const availableBr = Math.floor(brPoints)
  const spendSr = toPoints(sr)
  const spendBr = toPoints(br)
  const overdrawn = spendSr > availableSr || spendBr > availableBr
  const total = spendSr + spendBr
  const canConvert = total > 0 && !overdrawn && !pending

  const convert = () => {
    setError(null)
    setReceived(null)
    startTransition(async () => {
      try {
        const res = await fetch('/api/arena/points/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sr: spendSr, br: spendBr, requestId: requestId.current }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(data.error ?? 'The conversion did not finish. Try again.')
          return
        }
        setReceived(data.cloutbucksReceived)
        setSr('')
        setBr('')
        requestId.current = crypto.randomUUID()
        router.refresh()
      } catch {
        setError('Could not reach the server. Try again.')
      }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative isolate flex h-28 items-end overflow-hidden rounded-lg border border-border">
        <Image
          src="/images/cloutbucks-coins.jpg"
          alt="A pile of purple CloutBucks coins stamped with a silver C crest"
          fill
          sizes="(min-width: 1280px) 400px, 100vw"
          className="-z-10 object-cover"
        />
        <div className="flex w-full items-center gap-3 bg-gradient-to-t from-background/90 via-background/60 to-transparent p-3">
          <Coins className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-xs text-muted-foreground">CloutBucks balance</p>
            <p className="font-display text-xl font-bold tabular-nums">{fmt(balance)}</p>
          </div>
        </div>
      </div>

      <p className="text-sm text-pretty text-muted-foreground">
        Spend Skill Rating and Backer Rating points for in-app CloutBucks at 2x. Points you convert are deducted from your totals, so
        your rank can drop.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            Skill Rating to spend
            <button type="button" onClick={() => setSr(String(availableSr))} className="text-primary hover:underline">
              Max {availableSr.toLocaleString('en-US')}
            </button>
          </span>
          <input type="number" inputMode="numeric" min={0} max={availableSr} step={1} value={sr} onChange={(e) => setSr(e.target.value)} placeholder="0" className={fieldClass} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            Backer Rating to spend
            <button type="button" onClick={() => setBr(String(availableBr))} className="text-primary hover:underline">
              Max {availableBr.toLocaleString('en-US')}
            </button>
          </span>
          <input type="number" inputMode="numeric" min={0} max={availableBr} step={1} value={br} onChange={(e) => setBr(e.target.value)} placeholder="0" className={fieldClass} />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm tabular-nums" aria-live="polite">
          <span>{total.toLocaleString('en-US')} points</span>
          <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="font-semibold">{fmt(total * POINTS_TO_CLOUTBUCKS)} CloutBucks</span>
        </p>
        <Button onClick={convert} disabled={!canConvert} className="px-4">
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Convert points
        </Button>
      </div>

      {overdrawn ? (
        <p role="alert" className="text-sm text-destructive">
          You do not have that many points.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {received !== null ? (
        <p role="status" className="text-sm text-primary">
          Added {fmt(received)} CloutBucks to your wallet.
        </p>
      ) : null}
    </div>
  )
}
