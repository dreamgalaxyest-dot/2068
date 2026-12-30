'use client'

import { useEffect, useRef } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

/** A publishable key is safe in the browser; the hero key is preferred, with the legacy key as a fallback. */
function publishableKey() {
  return process.env.NEXT_PUBLIC_HERO_2068_STRIPE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ''
}

/**
 * The custom checkout button. The visible face is our own controller-styled button; the live Stripe
 * Buy Button (the original payment link) sits invisibly on top of it and receives the click, so
 * checkout and fulfilment stay exactly as they were. Stripe sizes its iframe to its own content, so
 * the iframe is scaled to cover the whole face and every pixel of our button is clickable.
 */
export function PaymentLinkButton({
  buyButtonId,
  label,
  price,
  className,
}: {
  buyButtonId: string
  label: string
  price?: string
  className?: string
}) {
  const key = publishableKey()
  const overlayRef = useRef<HTMLDivElement>(null)
  const stripeRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const overlay = overlayRef.current
    const stripe = stripeRef.current
    if (!overlay || !stripe) return

    // Stripe renders its iframe inside the element's shadow root, after its script upgrades the element.
    const findIframe = () => stripe.querySelector('stripe-buy-button')?.shadowRoot?.querySelector('iframe') ?? null

    const fit = () => {
      const iframe = findIframe()
      if (!iframe || !iframe.offsetWidth || !iframe.offsetHeight) return
      const scaleX = overlay.clientWidth / iframe.offsetWidth
      const scaleY = overlay.clientHeight / iframe.offsetHeight
      stripe.style.transform = `scale(${scaleX}, ${scaleY})`
    }

    const resizeObserver = new ResizeObserver(fit)
    resizeObserver.observe(overlay)
    let observedIframe: HTMLIFrameElement | null = null
    const poll = window.setInterval(() => {
      const iframe = findIframe()
      if (iframe && iframe !== observedIframe) {
        observedIframe = iframe
        resizeObserver.observe(iframe)
        iframe.addEventListener('load', fit)
      }
      fit()
    }, 400)

    return () => {
      window.clearInterval(poll)
      resizeObserver.disconnect()
    }
  }, [])

  if (!key) {
    return (
      <p role="alert" className={cn('rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground', className)}>
        Checkout could not load right now. Refresh the page, or contact support if it keeps happening.
      </p>
    )
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div role="group" aria-label={price ? `${label}, ${price}` : label} className="group relative isolate">
        <span aria-hidden className="ps-btn pointer-events-none w-full justify-between gap-3 px-5 group-focus-within:ring-2 group-focus-within:ring-ring">
          <span className="flex items-center gap-2">
            <Lock className="size-4" />
            {label}
          </span>
          {price ? <span className="tabular-nums">{price}</span> : null}
        </span>
        <div ref={overlayRef} className="absolute inset-0 z-10 overflow-hidden opacity-0">
          <div ref={stripeRef} className="w-max origin-top-left">
            <stripe-buy-button buy-button-id={buyButtonId} publishable-key={key} />
          </div>
        </div>
      </div>
      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-accent" aria-hidden />
        Encrypted checkout by Stripe
      </p>
    </div>
  )
}
