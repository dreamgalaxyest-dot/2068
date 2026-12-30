'use client'

import { CheckoutButton } from '@/components/checkout-button'
import { cn } from '@/lib/utils'

const OPTIONS = [
  { id: 'monthly', label: 'Monthly', price: '$30', unit: '/ month', note: 'Cancel any time' },
  { id: 'yearly', label: 'Yearly', price: '$100', unit: '/ year', note: 'Save $260 versus monthly' },
] as const

export function PlanPicker({ freeMonthActive }: { freeMonthActive: boolean }) {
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
            <CheckoutButton
              target={{ kind: 'plan', planId: o.id }}
              label={freeMonthActive ? 'Subscribe, pay after free month' : 'Subscribe'}
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Visa debit and prepaid cards only. Credit cards are declined automatically.</p>
    </div>
  )
}
