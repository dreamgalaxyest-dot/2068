import { cn } from '@/lib/utils'

export const BUY_BUTTONS = {
  thirtyDay: 'buy_btn_1UqMO3KDcRBB7ZFw8EKPPmwF',
  annual: 'buy_btn_1UqMPxKDcRBB7ZFwiM4Ry1hP',
  cloutbucks: 'buy_btn_1UqMS9KDcRBB7ZFweI4ez4NJ',
} as const

/** A publishable key is safe in the browser; the hero key is preferred, with the legacy key as a fallback. */
function publishableKey() {
  return process.env.NEXT_PUBLIC_HERO_2068_STRIPE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ''
}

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

export function StripeBuyButton({ buyButtonId }: { buyButtonId: string }) {
  const key = publishableKey()
  if (!key) {
    return (
      <p role="alert" className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
        Checkout is not available yet. The Stripe publishable key is missing.
      </p>
    )
  }
  return <stripe-buy-button buy-button-id={buyButtonId} publishable-key={key} />
}

/** Controller-styled frame around a Stripe Buy Button. */
export function PassCard({
  eyebrow,
  title,
  price,
  detail,
  buyButtonId,
  featured,
  className,
}: {
  eyebrow: string
  title: string
  price: string
  detail: string
  buyButtonId: string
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
      <div className="mt-auto min-w-0 overflow-hidden rounded-2xl border border-cyan-300/30 bg-gradient-to-b from-[#1a1650] to-[#0a1030] p-2 shadow-[0_0_24px_-6px_rgba(103,232,249,0.45),inset_0_1px_0_rgb(255_255_255/0.08)]">
        <div className="mx-auto max-w-full overflow-hidden rounded-xl [&_stripe-buy-button]:block [&_stripe-buy-button]:max-w-full">
          <StripeBuyButton buyButtonId={buyButtonId} />
        </div>
      </div>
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
        buyButtonId={BUY_BUTTONS.thirtyDay}
      />
      <PassCard
        eyebrow="Best value"
        title="Annual DG Platform Pass"
        price="$100"
        detail="A full year of competitive access at the lowest price per month."
        buyButtonId={BUY_BUTTONS.annual}
        featured
      />
    </div>
  )
}

export function CloutBucksPurchase() {
  return (
    <PassCard
      eyebrow="CloutBucks"
      title="1,000 CloutBucks"
      price="$100"
      detail="Add 1,000 CloutBucks to your wallet. Use them across Clout Books and Bragging Rights."
      buyButtonId={BUY_BUTTONS.cloutbucks}
      className="max-w-md"
    />
  )
}
