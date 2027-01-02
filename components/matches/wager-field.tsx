'use client'

import { useId } from 'react'
import { AlertTriangle, Coins } from 'lucide-react'
import { tierInfo } from '@/lib/tiers'

// Rank thresholds match ARENA_RANK_TIERS in lib/fintech/policy.ts: combined SR + BR points.
const TIER_STEPS: readonly { tier: string; min: number }[] = [
  { tier: 'Bronze', min: 0 },
  { tier: 'Silver', min: 1100 },
  { tier: 'Gold', min: 1500 },
  { tier: 'Platinum', min: 1900 },
  { tier: 'Diamond', min: 2300 },
  { tier: 'Nebula', min: 2700 },
  { tier: 'Supernova', min: 3100 },
] as const
import { cn } from '@/lib/utils'

const PRESETS = [0, 50, 100, 250, 500] as const
export const MAX_WAGER_CB = 100_000

/** Optional CloutBucks wager. Zero means a bragging-rights match with nothing at stake. */
export function WagerField({
  value,
  onChange,
  disabled,
  className,
  currentTier,
  points,
  max = MAX_WAGER_CB,
}: {
  value: number
  onChange: (next: number) => void
  disabled?: boolean
  className?: string
  /** Optional 7-tier rank and combined SR+BR points, used to show the live Tier Risk Warning. */
  currentTier?: string | null
  points?: number
  /** Host-set maximum wager in CloutBucks. */
  max?: number
}) {
  const cap = Math.max(0, Math.min(MAX_WAGER_CB, Math.floor(max)))
  const uid = useId()
  const custom = !PRESETS.includes(value as (typeof PRESETS)[number])
  // Losing a wager can cost rank points (1 point per 2 CB at the status conversion rate).
  const currentTierName = tierInfo(currentTier).tier
  const currentStep = TIER_STEPS.find((t) => t.tier === currentTierName) ?? TIER_STEPS[0]
  // Without an exact point total, use the minimum points of the current tier to estimate the risk.
  const basePoints = points ?? currentStep.min
  const projectedPoints = Math.max(0, basePoints - Math.floor(value / 2))
  const projectedStep = [...TIER_STEPS].reverse().find((t) => projectedPoints >= t.min) ?? TIER_STEPS[0]
  const demoted = Boolean(currentTier) && value > 0 && projectedStep.tier !== currentStep.tier
  const projectedTier = projectedStep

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
            disabled={p > cap}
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
            onChange(Math.min(cap, Number(digits || 0)))
          }}
          className={cn(
            'h-9 w-24 rounded-full border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            custom ? 'border-primary' : 'border-border',
          )}
        />
      </div>
      <p className="text-xs text-pretty text-muted-foreground">
        {value > 0
          ? `${value.toLocaleString('en-US')} CB is held in escrow now. The challenger matches it to accept, and the winner takes the pot.\n` +
            'Wagers are for status, rank progression and bragging rights only. CloutBucks have no cash value.'
          : 'Skip the wager and play for SR and bragging rights only.'}
      </p>
      {demoted ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-xs text-pretty text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Tier Risk Warning:</strong> losing this {value.toLocaleString('en-US')} CB wager can demote you from{' '}
            {currentStep.tier} down to {projectedTier.tier} on the 7-tier hierarchy (Supernova → Nebula → Diamond →
            Platinum → Gold → Silver → Bronze).
          </span>
        </p>
      ) : null}
    </fieldset>
  )
}
