'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Award,
  MessageCircle,
  ChevronDown,
  CircleHelp,
  Coins,
  Compass,
  CreditCard,
  Gamepad2,
  LifeBuoy,
  Newspaper,
  Orbit,
  Radio,
  ShieldCheck,
  Swords,
  Target,
  Trophy,
  UserRound,
  Users,
  Video,
  Wallet,
  Crown,
  type LucideIcon,
} from 'lucide-react'
import { BrandMark } from '@/components/brand-mark'
import { CommandSearch } from '@/components/command-search'
import { NotificationBell } from '@/components/notification-bell'
import { SettingsMenu } from '@/components/settings-menu'
import { SignOutButton } from '@/components/sign-out-button'
import { useQueue } from '@/components/queue-provider'
import { cn } from '@/lib/utils'

type NavItem = { href: string; label: string; icon: LucideIcon }

const PRIMARY: NavItem[] = [
  { href: '/', label: 'Cosmic Arena', icon: Orbit },
  { href: '/browse', label: 'Browse', icon: Compass },
  { href: '/crowdfund', label: '#CloutBook Live', icon: Coins },
  { href: '/predictions', label: 'Predictions', icon: Target },
  { href: '/lounges', label: 'Game Lounges', icon: Gamepad2 },
  { href: '/tournaments', label: 'Brackets', icon: Trophy },
  { href: '/leaderboards', label: '7-Tier Leaderboards', icon: Crown },
  { href: '/go-live', label: 'Go Live Studio', icon: Video },
  { href: '/trophy-case', label: 'Trophy Case', icon: Award },
]

const SECONDARY: NavItem[] = [
  { href: '/matchmaking', label: 'Browse', icon: Swords },
  { href: '/matches', label: 'Matches', icon: Radio },
  { href: '/orbit', label: 'The Orbit', icon: MessageCircle },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/squads', label: 'Squads', icon: Users },
  { href: '/news', label: 'News', icon: Newspaper },
  { href: '/partners', label: 'Partner Program', icon: CreditCard },
  { href: '/profile', label: 'Profile', icon: UserRound },
  { href: '/help', label: 'How To', icon: CircleHelp },
  { href: '/support', label: 'Support', icon: LifeBuoy },
]

const ADMIN: NavItem = { href: '/admin', label: 'Admin', icon: ShieldCheck }

export type HeaderViewer = { userId: string; tag: string; avatar: string }

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href)
}

function formatCloutBucks(cents: number) {
  return `${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} CB`
}

function MoreMenu({ items, pathname, signedIn }: { items: NavItem[]; pathname: string; signedIn: boolean }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const activeInside = items.some((i) => isActive(pathname, i.href))

  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          'flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
          (open || activeInside) && 'text-foreground',
        )}
      >
        More
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open ? (
        <div
          role="menu"
          className="glass-card absolute top-full right-0 z-40 mt-2 flex w-56 flex-col gap-0.5 rounded-xl bg-[#0b0d1e]/95 p-2 shadow-2xl"
        >
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              role="menuitem"
              onClick={() => setOpen(false)}
              aria-current={isActive(pathname, href) ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground',
                isActive(pathname, href) && 'bg-primary/15 text-foreground',
              )}
            >
              <Icon className="size-4 text-accent" aria-hidden="true" />
              {label}
            </Link>
          ))}
          {signedIn ? <SignOutButton className="mt-1" /> : null}
        </div>
      ) : null}
    </div>
  )
}

export function CosmicHeader({
  viewer,
  staff,
  walletCents,
  fanMode = false,
}: {
  viewer: HeaderViewer | null
  staff: boolean
  walletCents: number | null
  fanMode?: boolean
}) {
  const pathname = usePathname()
  const { online } = useQueue()
  const secondary = staff ? [...SECONDARY, ADMIN] : SECONDARY

  return (
    <header className="cosmic-header sticky top-0 z-30">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-1.5 px-3 sm:gap-3 sm:px-4 md:px-6">
        <Link href="/" className="group flex min-w-0 shrink-0 items-center gap-2.5 focus-visible:outline-none sm:gap-3">
          <BrandMark className="logo-pulse size-9 sm:size-11" sizes="(min-width: 640px) 44px, 36px" priority decorative />
          <span className="chrome-gold hidden font-display text-xl font-bold tracking-wide lg:block">DreamGalaxyEst</span>
          <span className="sr-only lg:hidden">DreamGalaxyEst home</span>
        </Link>

        <div className="flex min-w-0 flex-1 justify-end sm:justify-center">
          <CommandSearch />
        </div>

        <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2">
          <Link
            href="/matchmaking"
            title="Players online now"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-success/50 bg-success/10 px-2.5 text-xs font-semibold text-success shadow-[0_0_14px_-3px] shadow-success/60 transition-colors hover:bg-success/20 sm:gap-2 sm:px-3"
          >
            <span className={cn('size-2 rounded-full bg-success', online > 0 && 'animate-pulse')} aria-hidden="true" />
            <span className="tabular-nums">{online.toLocaleString('en-US')}</span>
            <span className="hidden xl:inline">Online</span>
            <span className="sr-only xl:hidden">players online now</span>
          </Link>

          {viewer && fanMode ? (
            <Link
              href="/partners"
              className="hidden h-9 items-center gap-1.5 rounded-full border border-primary/50 bg-primary/15 px-3 text-xs font-bold whitespace-nowrap text-primary transition-colors hover:bg-primary/25 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:flex"
            >
              <span>Fan Mode</span>
              <span aria-hidden>•</span>
              <span>Upgrade to Compete</span>
            </Link>
          ) : null}

          {viewer ? (
            <Link
              href="/wallet"
              title="CloutBucks balance"
              className="hidden h-9 shrink-0 items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 text-xs font-semibold text-gold tabular-nums transition-colors hover:bg-gold/20 sm:flex"
            >
              <Wallet className="size-3.5" aria-hidden="true" />
              {formatCloutBucks(walletCents ?? 0)}
              <span className="sr-only">CloutBucks balance</span>
            </Link>
          ) : null}

          {viewer ? <NotificationBell /> : null}
          {viewer ? (
            <SettingsMenu userId={viewer.userId} tag={viewer.tag} avatar={viewer.avatar} />
          ) : (
            <Link href="/sign-in" className="neon-btn shrink-0 !min-h-9 !px-3 !text-xs sm:!min-h-10 sm:!px-4">
              Sign in
            </Link>
          )}
        </div>
      </div>

      <nav aria-label="Main" className="border-t border-white/5">
        <div className="mx-auto hidden max-w-7xl items-center gap-1 px-4 md:flex md:px-6">
          {PRIMARY.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none',
                  active && 'text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent after:shadow-[0_0_10px] after:shadow-accent',
                )}
              >
                <Icon className={cn('size-4', active && 'text-accent')} aria-hidden="true" />
                {label}
              </Link>
            )
          })}
          <div className="ml-auto">
            <MoreMenu items={secondary} pathname={pathname} signedIn={Boolean(viewer)} />
          </div>
        </div>

        <div className="flex w-full max-w-full gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
          {[...PRIMARY, ...secondary].map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground',
                  active && 'border-accent/60 bg-accent/10 text-foreground',
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </Link>
            )
          })}
          {viewer ? <SignOutButton variant="icon" className="size-8 shrink-0 rounded-full" /> : null}
        </div>
      </nav>
    </header>
  )
}
