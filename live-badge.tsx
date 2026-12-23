import { cn } from '@/lib/utils'

/** Pulsing red "LIVE" pill, with the current viewer count when one is known. */
export function LiveBadge({ viewers, className }: { viewers?: number; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-destructive/60 bg-destructive/20 px-2 py-0.5 font-display text-[10px] font-bold tracking-wider text-foreground uppercase shadow-[0_0_12px_-2px] shadow-destructive',
        className,
      )}
    >
      <span className="relative flex size-1.5" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-destructive opacity-75" />
        <span className="relative inline-flex size-1.5 rounded-full bg-destructive" />
      </span>
      Live
      {typeof viewers === 'number' && viewers > 0 ? (
        <span className="font-sans font-medium tracking-normal normal-case text-muted-foreground">{viewers} watching</span>
      ) : null}
    </span>
  )
}

/** Small pulsing ring for avatars: wrap an avatar to mark its owner as live. */
export function LiveRing({ live, children, className }: { live: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('relative inline-flex', className)}>
      <span className={cn('rounded-2xl', live && 'ring-2 ring-destructive ring-offset-2 ring-offset-background')}>{children}</span>
      {live ? (
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-destructive px-1.5 py-px font-display text-[9px] font-bold tracking-wider text-white uppercase">
          Live
        </span>
      ) : null}
    </span>
  )
}
