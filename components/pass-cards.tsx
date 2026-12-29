import { PassBuyButton } from '@/components/pass-buy-button'
import { PASSES, formatCb, type PassId } from '@/lib/pass-catalog'
import { cn } from '@/lib/utils'

function ControllerGlyphs() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className="size-9 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path data-glyph="triangle" className="ps-glyph" d="M20 3.5 25 12H15z" />
      <circle data-glyph="circle" className="ps-glyph" cx="31.5" cy="20" r="4.2" />
      <path data-glyph="cross" className="ps-glyph" d="m16 31.5 8 8m0-8-8 8" transform="translate(0 -7)" />
      <rect data-glyph="square" className="ps-glyph" x="4.5" y="15.8" width="8.4" height="8.4" rx="1" />
    </svg>
  )
}

function PassCard({
  passId,
  eyebrow,
  detail,
  buttonLabel,
  featured,
}: {
  passId: PassId
  eyebrow: string
  detail: string
  buttonLabel: string
  featured?: boolean
}) {
  const pass = PASSES[passId]
  return (
    <article className={cn('ps-controller flex flex-col gap-5 p-6', featured && 'md:-translate-y-1')}>
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-[11px] font-semibold tracking-[0.25em] text-accent uppercase">{eyebrow}</p>
          <h3 className="mt-1 font-display text-lg font-bold text-balance">{pass.label}</h3>
        </div>
        <ControllerGlyphs />
      </header>
      <div>
        <p className="font-display text-4xl font-bold tabular-nums">{formatCb(pass.costCb)}</p>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">{detail}</p>
      </div>
      <PassBuyButton className="mt-auto" passId={passId} label={buttonLabel} />
    </article>
  )
}

export function PlatformPasses() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <PassCard
        passId="monthly"
        eyebrow="30 days"
        detail="Full competitive access for 30 days. Flexible and easy to renew."
        buttonLabel="Get 30-day pass"
      />
      <PassCard
        passId="yearly"
        eyebrow="Best value"
        detail="A full year of competitive access at the lowest cost per month."
        buttonLabel="Get annual pass"
        featured
      />
    </div>
  )
}
