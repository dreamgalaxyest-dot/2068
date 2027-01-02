import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

/** Billing was replaced by the Partner Program. Old links land on Step 1. */
export default function BillingPage() {
  redirect('/partners')
}
