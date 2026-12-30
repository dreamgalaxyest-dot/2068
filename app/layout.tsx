import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Chakra_Petch, Inter } from 'next/font/google'
import Script from 'next/script'
import { AppShell } from '@/components/app-shell'
import { FloatingDock } from '@/components/floating-dock'
import { PwaProvider } from '@/components/pwa/pwa-provider'
import { QueueProvider } from '@/components/queue-provider'
import { SpaceBackdrop } from '@/components/space-backdrop'
import { getMembership } from '@/lib/access'
import { getWalletView } from '@/lib/arena/wallet-view'
import { PresenceHeartbeat } from '@/components/presence-heartbeat'
import { getOnlineCount } from '@/lib/presence'
import { getQueueSnapshot } from '@/lib/queue'
import { getStaffRoles } from '@/lib/roles'
import { getSessionUser } from '@/lib/session'
import { getViewer } from '@/lib/viewer'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const chakra = Chakra_Petch({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-chakra',
})

function resolveSiteOrigin() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (!raw) return 'https://www.dreamgalaxyest.com'
  try {
    return new URL(raw).origin
  } catch {
    return 'https://www.dreamgalaxyest.com'
  }
}

const SITE_ORIGIN = resolveSiteOrigin()

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: 'Dream Galaxy EST — Competitive Gaming Platform',
    template: '%s · Dream Galaxy EST',
  },
  description:
    'Live tournament brackets, solo and 1v1 matchmaking, crowdfunded bragging-rights tournaments, and rank tracking on Dream Galaxy EST.',
  openGraph: {
    type: 'website',
    siteName: 'Dream Galaxy EST',
    url: SITE_ORIGIN,
    title: 'Dream Galaxy EST — Competitive Gaming Platform',
    description:
      'Live tournament brackets, solo and 1v1 matchmaking, crowdfunded bragging-rights tournaments, and rank tracking on Dream Galaxy EST.',
    images: [{ url: '/images/og-image.jpg', width: 1200, height: 630, alt: 'Dream Galaxy EST logo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dream Galaxy EST — Competitive Gaming Platform',
    description:
      'Live tournament brackets, solo and 1v1 matchmaking, crowdfunded bragging-rights tournaments, and rank tracking on Dream Galaxy EST.',
    images: ['/images/og-image.jpg'],
  },
  icons: {
    icon: [
      { url: '/icon-light-32x32.png', media: '(prefers-color-scheme: light)' },
      { url: '/icon-dark-32x32.png', media: '(prefers-color-scheme: dark)' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/pwa-icon/180', sizes: '180x180', type: 'image/png' }],
  },
  applicationName: 'Dream Galaxy EST',
  appleWebApp: { capable: true, title: 'DG', statusBarStyle: 'black-translucent' },
  other: { 'mobile-web-app-capable': 'yes' },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#09090b',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

// The shell reads the signed-in viewer, live queue and wallet on every request.
export const dynamic = 'force-dynamic'

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const viewer = await getViewer().catch(() => null)
  const [queue, onlineCount] = await Promise.all([getQueueSnapshot(viewer?.userId), getOnlineCount()])
  const sessionUser = viewer ? await getSessionUser().catch(() => null) : null
  const staff = viewer ? (await getStaffRoles(sessionUser)).length > 0 : false
  const wallet = viewer ? await getWalletView(viewer.userId) : null
  const membershipStatus = sessionUser ? (await getMembership(sessionUser).catch(() => null))?.membershipStatus ?? 'EXPIRED' : null
  return (
    <html lang="en" className={`dark bg-background ${inter.variable} ${chakra.variable}`}>
      <body className="isolate antialiased">
        <SpaceBackdrop />
        <QueueProvider initial={queue} initialOnline={onlineCount}>
          <AppShell
            staff={staff}
            membershipStatus={membershipStatus}
            walletCents={wallet?.cloutbucksCents ?? null}
            viewer={
              viewer
                ? { userId: viewer.userId, tag: viewer.tag, rating: viewer.totalPoints, tier: viewer.tier, mode: viewer.mode, avatar: viewer.avatar }
                : null
            }
          >
            {children}
          </AppShell>
        </QueueProvider>
        <FloatingDock />
        {viewer ? <PresenceHeartbeat /> : null}
        <PwaProvider />
        <Script src="https://js.stripe.com/v3/buy-button.js" strategy="afterInteractive" />
        {/* The analytics script is only served on Vercel; skip it on other hosts so it does not 404. */}
        {process.env.NODE_ENV === 'production' && process.env.VERCEL ? <Analytics /> : null}
      </body>
    </html>
  )
}
