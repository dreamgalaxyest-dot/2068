'use client'

import Script from 'next/script'
import { createElement } from 'react'

const PUBLISHABLE_KEY =
  'pk_live_51Un9C2KDcRBB7ZFwPGvv1xCzS9EGLFZIVG3NPWNN7CLdGBgXdztvoSRrrq8KNNAAD3m2yU8c9VSriltSwfrJoxIR00LRnFje7x'

const BUY_BUTTON_IDS = [
  'buy_btn_1UqM5SKDcRBB7ZFwXwhSJN3g',
  'buy_btn_1UqM4mKDcRBB7ZFwqMBaENIu',
  'buy_btn_1UqLjVKDcRBB7ZFwWKtKsDRU',
] as const

export function StripeBuyButtons() {
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-5">
      <Script
        id="stripe-buy-button-script"
        src="https://js.stripe.com/v3/buy-button.js"
        strategy="afterInteractive"
      />
      <div className="flex flex-wrap items-center gap-3">
        {BUY_BUTTON_IDS.map((id) =>
          createElement('stripe-buy-button', {
            key: id,
            'buy-button-id': id,
            'publishable-key': PUBLISHABLE_KEY,
          }),
        )}
      </div>
    </div>
  )
}
