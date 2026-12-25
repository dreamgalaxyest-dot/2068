import Link from 'next/link'

export type LegalSection = { id: string; heading: string; paragraphs: string[] }

const SIBLINGS = [
  { href: '/terms', label: 'Terms of Service' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/community-rules', label: 'Community Rules' },
]

export function LegalDocument({
  title,
  intro,
  meta,
  sections,
  current,
}: {
  title: string
  intro?: string
  meta: string
  sections: LegalSection[]
  current: string
}) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 lg:flex-row lg:gap-12">
      <aside className="lg:sticky lg:top-24 lg:w-64 lg:shrink-0 lg:self-start">
        <nav aria-label="Legal documents" className="glass-card rounded-2xl p-4">
          <p className="font-display text-xs font-semibold tracking-[0.25em] text-accent uppercase">Legal</p>
          <ul className="mt-3 flex flex-col gap-1">
            {SIBLINGS.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  aria-current={s.href === current ? 'page' : undefined}
                  className="block rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-primary/15 aria-[current=page]:font-medium aria-[current=page]:text-foreground"
                >
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-5 border-t border-border pt-4 text-xs font-semibold tracking-wider text-muted-foreground uppercase">On this page</p>
          <ol className="mt-2 hidden flex-col gap-1 lg:flex">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block py-1 text-sm text-muted-foreground hover:text-foreground">
                  {s.heading.replace(/^\d+\.\s*/, '')}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </aside>

      <article className="min-w-0 flex-1">
        <header className="mb-8 border-b border-border pb-8">
          <p className="font-display text-xs font-semibold tracking-[0.25em] text-accent uppercase">DreamGalaxyEst</p>
          <h1 className="mt-2 text-3xl font-bold text-balance md:text-5xl">{title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">{meta}</p>
          {intro ? <p className="mt-5 max-w-2xl text-base leading-relaxed text-pretty text-muted-foreground">{intro}</p> : null}
        </header>
        <div className="flex flex-col gap-10">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-balance md:text-2xl">{s.heading}</h2>
              <div className="mt-3 flex flex-col gap-3">
                {s.paragraphs.map((p) => (
                  <p key={p} className="max-w-3xl leading-relaxed text-pretty text-muted-foreground">
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
        <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">
          Questions? Reach us through the{' '}
          <Link href="/support" className="text-accent underline-offset-4 hover:underline">
            Support page
          </Link>
          .
        </p>
      </article>
    </div>
  )
}
