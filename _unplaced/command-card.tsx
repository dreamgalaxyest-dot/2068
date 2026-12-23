import Link from 'next/link'
import { ArrowRight, type LucideIcon } from 'lucide-react'

/** One quadrant of the home command grid: a glass card with a title row, live content and a single link. */
export function CommandCard({
  icon: Icon,
  title,
  description,
  href,
  hrefLabel,
  children,
}: {
  icon: LucideIcon
  title: string
  description: string
  href: string
  hrefLabel: string
  children: React.ReactNode
}) {
  return (
    <section className="glass-card glass-spot glass-card-hover flex flex-col gap-5 rounded-2xl p-5 md:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 text-accent">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-display text-lg font-bold tracking-wide">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="flex-1">{children}</div>
      <Link
        href={href}
        className="flex items-center gap-1.5 self-start text-sm font-semibold text-accent hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {hrefLabel}
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </Link>
    </section>
  )
}
