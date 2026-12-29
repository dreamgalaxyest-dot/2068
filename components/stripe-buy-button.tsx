import { CheckoutButton, type CheckoutTarget } from '@/components/checkout-button'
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

/** Controller-styled frame around a Stripe Buy Button. */
export function PassCard({
  eyebrow,
  title,
  price,
  detail,
  target,
  buttonLabel,
  featured,
  className,
}: {
  eyebrow: string
  title: string
  price: string
  detail: string
  target: CheckoutTarget
  buttonLabel: string
  featured?: boolean
  className?: string
}) {
  return (
    <article className={cn('ps-controller flex flex-col gap-5 p-6', featured && 'md:-translate-y-1', className)}>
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
      <CheckoutButton className="mt-auto" target={target} label={buttonLabel} price={price} />
    </article>
  )
}

export function PlatformPasses() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <PassCard
        eyebrow="30 days"
        title="30-Day DG Platform Pass"
        price="$30"
        detail="Full competitive access for 30 days. Flexible and easy to renew."
        target={{ kind: 'plan', planId: 'monthly' }}
        buttonLabel="Get 30-day pass"
      />
      <PassCard
        eyebrow="Best value"
        title="Annual DG Platform Pass"
        price="$100"
        detail="A full year of competitive access at the lowest price per month."
        target={{ kind: 'plan', planId: 'yearly' }}
        buttonLabel="Get annual pass"
        featured
      />
    </div>
  )
}

export function CloutBucksPurchase() {
  return (
    <PassCard
      eyebrow="Wallet top-up"
      title="Add $100 to your wallet"
      price="$100"
      detail="Funds land in your wallet once Stripe confirms the payment. Convert them to CloutBucks for matches and wagers."
      target={{ kind: 'deposit', dollars: 100 }}
      buttonLabel="Add funds"
      className="max-w-md"
    />
  )
}
