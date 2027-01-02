import { Lock } from 'lucide-react'
import { PaymentLinkButton } from '@/components/payment-link-button'
import { cn } from '@/lib/utils'

export const BUY_BUTTONS = {
  thirtyDay: 'buy_btn_1UqMO3KDcRBB7ZFw8EKPPmwF',
  annual: 'buy_btn_1UqMPxKDcRBB7ZFwiM4Ry1hP',
} as const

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

/** Controller-styled card whose custom button sits in front of a live Stripe Buy Button. */
export function PassCard({
  eyebrow,
  title,
  price,
  detail,
  buyButtonId,
  buttonLabel,
  featured,
  locked,
  badge,
  className,
}: {
  eyebrow: string
  title: string
  price: string
  detail: string
  buyButtonId?: string
  buttonLabel: string
  featured?: boolean
  locked?: boolean
  badge?: string
  className?: string
}) {
  return (
    <article className={cn('ps-controller flex flex-col gap-5 p-6', featured && 'md:-translate-y-1', locked && 'opacity-80', className)}>
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-[11px] font-semibold tracking-[0.25em] text-accent uppercase">{eyebrow}</p>
          <h3 className="mt-1 font-display text-lg font-bold text-balance">{title}</h3>
        </div>
        <ControllerGlyphs />
      </header>
      <div>
        <p className="font-display text-4xl font-bold tabular-nums">{price}</p>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">{detail}</p>
      </div>
      {badge ? (
        <p className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-[11px] font-semibold tracking-wide text-gold uppercase">
          {badge}
        </p>
      ) : null}
      {locked ? (
        <p className="mt-auto flex items-center justify-center gap-2 rounded-lg border border-border bg-secondary/40 px-4 py-3 text-sm font-semibold text-muted-foreground">
          <Lock className="size-4" aria-hidden="true" />
          {buttonLabel}
        </p>
      ) : buyButtonId ? (
        <PaymentLinkButton className="mt-auto" buyButtonId={buyButtonId} label={buttonLabel} price={price} />
      ) : null}
    </article>
  )
}

/** The existing $30 / $100 Stripe checkout cards, re-labelled as the DGE Partner Passes. */
export function PlatformPasses() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <PassCard
        eyebrow="$400/mo Performance Tier"
        title="DGE Monthly Partner Pass"
        price="$30/mo"
        detail="Monthly partner seat billing. Re-qualified every 30 days against the roster minimums."
        buyButtonId={BUY_BUTTONS.thirtyDay}
        buttonLabel="Activate monthly partner pass"
      />
      <PassCard
        eyebrow="$4,800/yr Tier"
        title="DGE Elite Annual Partner Pass"
        price="$100/yr"
        detail="Elite annual partner seat. Invite-only until the next platform milestone."
        badge="LOCKED / INVITE-ONLY UNTIL PLATFORM MILESTONE"
        locked
        buttonLabel="Locked · Invite-only until platform milestone"
        featured
      />
    </div>
  )
}
