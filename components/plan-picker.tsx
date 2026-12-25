'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Checkout from '@/app/components/checkout'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const OPTIONS = [
  { id: 'monthly', label: 'Monthly', price: '$30', unit: '/ month', note: 'Cancel any time' },
  { id: 'yearly', label: 'Yearly', price: '$100', unit: '/ year', note: 'Save $260 versus monthly' },
] as const

type PlanId = (typeof OPTIONS)[number]['id']

export function PlanPicker({ freeMonthActive }: { freeMonthActive: boolean }) {
  const router = useRouter()
  const [planId, setPlanId] = useState<PlanId | null>(null)

  if (planId) {
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded-xl bg-white p-2">
          <Checkout key={planId} productId={planId} />
        </div>
        <Button
          variant="outline"
          onClick={() => {
            setPlanId(null)
            router.refresh()
          }}
          className="self-start px-4"
        >
          Choose a different plan
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {OPTIONS.map((o) => (
          <div key={o.id} className={cn('flex flex-col gap-4 rounded-xl border border-border bg-secondary/40 p-5', o.id === 'yearly' && 'border-primary/50')}>
            <div>
              <p className="text-sm font-semibold text-muted-foreground">{o.label}</p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums">
                {o.price} <span className="text-sm font-medium text-muted-foreground">{o.unit}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{o.note}</p>
            </div>
            <button type="button" onClick={() => setPlanId(o.id)} className="ps-btn text-center">
              {freeMonthActive ? 'Subscribe, first charge after free month' : 'Subscribe'}
            </button>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Visa debit and prepaid cards only. Credit cards are declined automatically.</p>
    </div>
  )
}
