'use client'

import { useState, useTransition } from 'react'
import {
  cancelPlatformTournamentAction,
  startPlatformTournamentAction,
  type PlatformActionState,
} from '@/app/actions/platform-tournaments'
import { Button } from '@/components/ui/button'

export function PlatformTournamentControls({ eventId, canStart }: { eventId: string; canStart: boolean }) {
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<PlatformActionState>({})

  function run(action: (id: string) => Promise<PlatformActionState>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    startTransition(async () => setResult(await action(eventId)))
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex gap-2">
        <Button size="sm" disabled={pending || !canStart} onClick={() => run(startPlatformTournamentAction)}>
          Start now
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(cancelPlatformTournamentAction, 'Cancel this tournament and remove everyone who registered?')
          }
        >
          Cancel
        </Button>
      </div>
      <p role="status" className="text-xs">
        {result.error ? <span className="text-destructive">{result.error}</span> : null}
        {result.ok ? <span className="text-success">{result.message}</span> : null}
      </p>
    </div>
  )
}
