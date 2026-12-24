const BRANDS = [
  { name: 'Bragging Rights', image: '/images/bragging-rights-logo.jpg' },
  { name: 'Clout Books', image: '/images/clout-books-logo.jpg' },
]

export function PartnerBrands() {
  return (
    <ul className="flex flex-wrap gap-x-10 gap-y-6" aria-label="Our companies">
      {BRANDS.map((brand) => (
        <li key={brand.name} className="star-dust relative flex items-center gap-4 overflow-hidden rounded-2xl py-3 pr-6 pl-3">
          <span
            aria-hidden="true"
            className="brand-emblem relative size-20 shrink-0 rounded-full"
            style={{ backgroundImage: `url(${brand.image})` }}
          />
          <span className="relative flex flex-col">
            <span className="font-display text-xl leading-tight font-bold tracking-[0.2em] text-foreground uppercase">{brand.name}</span>
            <span className="text-xs tracking-widest text-muted-foreground uppercase">A Dream Galaxy EST company</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
