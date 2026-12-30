import type { ReactNode, SVGProps } from 'react'
import { cn } from '@/lib/utils'

type IconProps = SVGProps<SVGSVGElement>

function TwitchIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.43l-3 3v-3H6.857V1.714h13.714Z" />
    </svg>
  )
}

function XIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

function InstagramIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function YouTubeIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.27 5 12 5 12 5s-6.27 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2C2 8.78 2 12 2 12s0 3.22.4 4.8a2.5 2.5 0 0 0 1.76 1.77C5.73 19 12 19 12 19s6.27 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77C22 15.22 22 12 22 12s0-3.22-.4-4.8ZM10 15.2V8.8l5.2 3.2Z" />
    </svg>
  )
}

function KickIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z" />
    </svg>
  )
}

type Social = { name: string; handle: string; href: string; icon: ReactNode; tone: string }

const SOCIALS: Social[] = [
  {
    name: 'Twitch',
    handle: 'dreamgalaxyestpodcast',
    href: 'https://twitch.tv/dreamgalaxyestpodcast',
    icon: <TwitchIcon className="size-5" />,
    tone: 'hover:border-[#9146ff]/70 hover:bg-[#9146ff]/15 hover:text-[#c4a1ff]',
  },
  {
    name: 'X',
    handle: 'DreamGalaxyEst',
    href: 'https://x.com/DreamGalaxyEst',
    icon: <XIcon className="size-5" />,
    tone: 'hover:border-white/60 hover:bg-white/10 hover:text-white',
  },
  {
    name: 'Instagram',
    handle: 'DreamGalaxyEst',
    href: 'https://instagram.com/DreamGalaxyEst',
    icon: <InstagramIcon className="size-5" />,
    tone: 'hover:border-[#ff4f9a]/70 hover:bg-[#ff4f9a]/15 hover:text-[#ff8cc0]',
  },
  {
    name: 'YouTube',
    handle: 'dreamgalaxyest',
    href: 'https://youtube.com/@dreamgalaxyest?si=CXM7p92YBXPCClwH',
    icon: <YouTubeIcon className="size-5" />,
    tone: 'hover:border-[#ff2d2d]/70 hover:bg-[#ff2d2d]/15 hover:text-[#ff7a7a]',
  },
  {
    name: 'Kick',
    handle: 'DreamGalaxyEst',
    href: 'https://kick.com/DreamGalaxyEst',
    icon: <KickIcon className="size-5" />,
    tone: 'hover:border-[#53fc18]/70 hover:bg-[#53fc18]/15 hover:text-[#53fc18]',
  },
]

export function SocialLinks({ className }: { className?: string }) {
  return (
    <ul aria-label="DreamGalaxyEst on social media" className={cn('flex flex-wrap items-center gap-2.5', className)}>
      {SOCIALS.map((s) => (
        <li key={s.name}>
          <a
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${s.name}: ${s.handle} (opens in a new tab)`}
            title={s.name}
            className={cn(
              'flex size-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-muted-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              s.tone,
            )}
          >
            {s.icon}
          </a>
        </li>
      ))}
    </ul>
  )
}
