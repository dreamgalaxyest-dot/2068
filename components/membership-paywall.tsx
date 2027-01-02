import Link from 'next/link'
import { Lock } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function MembershipPaywall() {
  return (
    <section
      aria-labelledby="paywall-title"
      className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-2xl border border-border bg-card/80 p-8 text-center backdrop-blur"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Lock className="size-6" aria-hidden />
      </span>
      <h1 id="paywall-title" className="font-heading text-2xl font-semibold text-balance">
        Your free month has ended
      </h1>
      <p className="text-pretty text-muted-foreground">
        Dream Galaxy EST is free for your first 30 days. To keep competing, backing matches and going live, choose a
        membership. Your points, wallet balance and withdrawals stay yours and are never locked.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href="/partners" className={cn(buttonVariants({ size: 'lg' }))}>
          Choose a plan
        </Link>
        <Link href="/help" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}>
          How membership works
        </Link>
      </div>
    </section>
  )
}
