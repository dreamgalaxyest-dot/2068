import Image from 'next/image'
import { cn } from '@/lib/utils'

type BrandMarkProps = {
  className?: string
  sizes?: string
  priority?: boolean
  decorative?: boolean
}

// The source logo is a 2698x1472 banner with the circular badge centered and ~75% of its height.
// object-cover fills the square by height, then scale-[1.34] zooms the badge to the element's edge.
export function BrandMark({ className, sizes = '64px', priority, decorative }: BrandMarkProps) {
  return (
    <span className={cn('brand-mark relative block shrink-0 overflow-hidden rounded-full', className)}>
      <Image
        src="/images/dg-logo.jpg"
        alt={decorative ? '' : 'Dream Galaxy logo'}
        fill
        sizes={sizes}
        priority={priority}
        className="scale-[1.34] object-cover"
      />
    </span>
  )
}
