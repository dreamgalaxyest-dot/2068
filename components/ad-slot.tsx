'use client'

import { useEffect, useId, useRef } from 'react'
import { cn } from '@/lib/utils'

type AdsWindow = Window & { adsbygoogle?: unknown[] }

/**
 * Responsive Google AdSense slot. It renders nothing until NEXT_PUBLIC_ADSENSE_CLIENT is set,
 * so it can stay in the layout without affecting the design or blocking content.
 */
export function AdSlot({
  slot,
  format = 'auto',
  className,
}: {
  /** AdSense ad unit id. Defaults to NEXT_PUBLIC_ADSENSE_SLOT. */
  slot?: string
  format?: 'auto' | 'horizontal' | 'rectangle' | 'vertical'
  className?: string
}) {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT
  const unit = slot ?? process.env.NEXT_PUBLIC_ADSENSE_SLOT
  const pushed = useRef(false)
  const id = useId()

  useEffect(() => {
    if (!client || !unit || pushed.current) return
    pushed.current = true
    const win = window as AdsWindow
    try {
      if (!document.querySelector('script[data-dg-adsense]')) {
        const script = document.createElement('script')
        script.async = true
        script.dataset.dgAdsense = 'true'
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`
        script.crossOrigin = 'anonymous'
        document.head.appendChild(script)
      }
      win.adsbygoogle = win.adsbygoogle ?? []
      win.adsbygoogle.push({})
    } catch {
      // An ad blocker or offline preview must never break the page.
    }
  }, [client, unit])

  if (!client || !unit) return null

  return (
    <aside aria-label="Advertisement" className={cn('my-4 w-full overflow-hidden rounded-xl border border-white/5', className)}>
      <p className="px-2 pt-2 pb-1 text-[10px] tracking-[0.2em] text-muted-foreground/60 uppercase">Sponsored</p>
      <ins
        key={id}
        className="adsbygoogle block w-full"
        style={{ display: 'block', minHeight: 90 }}
        data-ad-client={client}
        data-ad-slot={unit}
        data-ad-format={format}
        data-full-width-responsive="true"
      />
    </aside>
  )
}
