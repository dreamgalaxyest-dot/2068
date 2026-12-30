'use client'

import { Phone, Video } from 'lucide-react'
import { faceTimeController } from '@/components/facetime/facetime-controller'
import { useFaceTimeState } from '@/components/facetime/use-facetime'
import type { CallKind } from '@/lib/social/facetime-rules'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Starts a DGE Friend FaceTime video or voice call to an accepted friend. */
export function FaceTimeCallButton({
  friend,
  kind = 'video',
  label,
  compact,
  className,
}: {
  friend: { userId: string; tag: string; avatar: string }
  kind?: CallKind
  label?: string
  compact?: boolean
  className?: string
}) {
  const state = useFaceTimeState()
  const busy = state.phase === 'ringing' || state.phase === 'active' || state.phase === 'ended' || Boolean(state.incoming)
  const text = label ?? (kind === 'video' ? 'FaceTime' : 'Voice call')
  return (
    <button
      type="button"
      onClick={() => void faceTimeController.startCall(friend, kind)}
      disabled={busy}
      title={busy ? 'You are already in a call' : `${text} ${friend.tag}`}
      aria-label={`${kind === 'video' ? 'Video FaceTime' : 'Voice'} call ${friend.tag}`}
      className={cn(buttonVariants({ variant: 'outline' }), 'gap-2', compact && 'size-9 p-0', className)}
    >
      {kind === 'video' ? <Video className="size-4" aria-hidden /> : <Phone className="size-4" aria-hidden />}
      {compact ? null : <span>{text}</span>}
    </button>
  )
}
