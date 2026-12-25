const BRANDS = [
  {
    name: 'Bragging Rights',
    short: 'BR',
    image: '/images/bragging-rights-logo.jpg',
    tagline: 'A Dream Galaxy Est Platform',
  },
  {
    name: 'Clout Books',
    short: 'CB',
    image: '/images/clout-books-logo.jpg',
    tagline: 'A Dream Galaxy Est Franchise',
  },
]

export function PartnerBrands() {
  return (
    <ul className="flex flex-col gap-4 sm:flex-row sm:flex-wrap" aria-label="Our platforms">
      {BRANDS.map((brand) => (
        <li
          key={brand.name}
          className="star-dust glass-card relative flex flex-1 items-center gap-4 overflow-hidden rounded-2xl py-3 pr-6 pl-3 sm:min-w-72 sm:flex-none"
        >
          <span
            role="img"
            aria-label={`${brand.name} logo`}
            className="brand-emblem relative size-16 shrink-0 rounded-full"
            style={{ backgroundImage: `url(${brand.image})` }}
          />
          <span className="relative flex flex-col gap-0.5">
            <span className="font-display text-lg leading-tight font-bold tracking-[0.18em] text-foreground uppercase">
              {brand.name} <span className="text-accent">({brand.short})</span>
            </span>
            <span className="text-xs tracking-wide text-muted-foreground">{brand.tagline}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
