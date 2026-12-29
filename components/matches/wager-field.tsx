'use client'

import { useId } from 'react'
import { Coins } from 'lucide-react'
import { cn } from '@/lib/utils'

const PRESETS = [0, 50, 100, 250, 500] as const
export const MAX_WAGER_CB = 100_000

/** Optional CloutBucks wager. Zero means a bragging-rights match with nothing at stake. */
export function WagerField({
  value,
  onChange,
  disabled,
  className,
}: {
  value: number
  onChange: (next: number) => void
  disabled?: boolean
  className?: string
}) {
  const uid = useId()
  const custom = !PRESETS.includes(value as (typeof PRESETS)[number])

  return (
    <fieldset disabled={disabled} className={cn('flex flex-col gap-2', className)}>
      <legend className="mb-1 flex items-center gap-1.5 text-sm font-medium">
        <Coins className="size-4 text-accent" aria-hidden="true" />
        Wager <span className="font-normal text-muted-foreground">(optional, CloutBucks)</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={value === p}
            onClick={() => onChange(p)}
            className={cn(
              'h-9 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              value === p ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-secondary/40 hover:bg-secondary',
            )}
          >
            {p === 0 ? 'No wager' : `${p} CB`}
          </button>
        ))}
        <label htmlFor={`${uid}-custom`} className="sr-only">
          Custom wager in CloutBucks
        </label>
        <input
          id={`${uid}-custom`}
          inputMode="numeric"
          placeholder="Custom"
          value={custom ? String(value) : ''}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
            onChange(Math.min(MAX_WAGER_CB, Number(digits || 0)))
          }}
          className={cn(
            'h-9 w-24 rounded-full border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            custom ? 'border-primary' : 'border-border',
          )}
        />
      </div>
      <p className="text-xs text-pretty text-muted-foreground">
        {value > 0
          ? `${value.toLocaleString('en-US')} CB is held in escrow now. The challenger matches it to accept, and the winner takes the pot.`
          : 'Skip the wager and play for SR and bragging rights only.'}
      </p>
    </fieldset>
  )
}
