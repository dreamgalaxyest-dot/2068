import Link from 'next/link'
import { PartnerBrands } from '@/components/partner-brands'
import { SocialLinks } from '@/components/social-links'

type FooterLink = { label: string; href?: string }

const GROUPS: { title: string; links: FooterLink[] }[] = [
  { title: 'Platforms', links: [{ label: '#BraggingRights' }, { label: '#CloutBook' }] },
  {
    title: 'Resources',
    links: [
      { label: 'How to', href: '/help' },
      { label: 'Support', href: '/support' },
      { label: 'News', href: '/news' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms of Service', href: '/terms' },
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Community Rules', href: '/community-rules' },
    ],
  },
]

const DISCLAIMERS = [
  {
    title: 'Skill-based competition',
    body: 'DreamGalaxyEst is a skill-based competition and community platform. Backing and crowdfunding use CloutBucks, our free-to-earn status currency, which has no cash value, cannot be purchased with real money, cannot be cashed out, and is not an investment.',
  },
  {
    title: 'Age policy',
    body: '13+ for free viewing and non-monetary CloutBucks status play. 18+ for Stripe payouts, 1099 partner contracts and paid creator earnings.',
  },
  {
    title: 'Not for Fame & wagers',
    body: 'Not for Fame matches award bragging rights only (#BR and #SR points) and cannot be backed. CloutBucks wagers are for status and rank progression only.',
  },
  {
    title: 'Trademarks',
    body: 'Game titles, logos and trademarks belong to their respective owners and are not endorsed by or affiliated with this platform.',
  },
  {
    title: 'Verification',
    body: 'Identity details submitted for verification are used only to prevent duplicate accounts.',
  },
]

export function SiteFooter() {
  return (
    <footer className="footer-glass mt-8 px-4 pt-12 pb-8 text-sm text-muted-foreground md:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-10">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_2fr] lg:gap-16">
          <div className="flex flex-col gap-5">
            <PartnerBrands />
            <p className="max-w-sm leading-relaxed text-pretty">
              Compete on skill, earn bragging rights and build your legacy in a community for players 13+ (18+ for Stripe payouts and 1099 Partner contracts).
            </p>
            <div className="flex flex-col gap-3">
              <h2 className="font-display text-xs font-semibold tracking-[0.25em] text-foreground uppercase">Follow DreamGalaxyEst</h2>
              <SocialLinks />
            </div>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-4">
                <h2 className="font-display text-xs font-semibold tracking-[0.25em] text-foreground uppercase">{group.title}</h2>
                <ul className="flex flex-col gap-2.5">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      {link.href ? (
                        <Link href={link.href} className="transition-colors hover:text-foreground focus-visible:text-foreground">
                          {link.label}
                        </Link>
                      ) : (
                        <span className="font-display font-semibold tracking-wide text-accent">{link.label}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <section aria-label="Disclosures" className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {DISCLAIMERS.map((d) => (
            <div key={d.title} className="bg-background/80 p-5 backdrop-blur">
              <h3 className="font-display text-xs font-semibold tracking-[0.2em] text-foreground uppercase">{d.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-pretty">{d.body}</p>
            </div>
          ))}
        </section>

        <div className="flex flex-col gap-3 border-t border-border pt-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; 2027 DreamGalaxyEst LLC. Established 2024. All rights reserved.</p>
          <p>
            Use of this site is subject to our{' '}
            <Link href="/terms" className="text-foreground underline-offset-4 hover:underline">
              Terms of Service
            </Link>
            ,{' '}
            <Link href="/privacy" className="text-foreground underline-offset-4 hover:underline">
              Privacy Policy
            </Link>{' '}
            and{' '}
            <Link href="/community-rules" className="text-foreground underline-offset-4 hover:underline">
              Community Rules
            </Link>
            .
          </p>
        </div>
      </div>
    </footer>
  )
}
