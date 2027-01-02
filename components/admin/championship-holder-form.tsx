'use client'

import { useActionState, useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { clearChampionshipHolderAction, setChampionshipHolderAction, type AdminState } from '@/app/actions/admin'

const field =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-secondary/60 px-3 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

/** One championship award row: set the current holder by gamertag, or clear it back to unclaimed. */
export function ChampionshipHolderForm({
  awardKey,
  awardName,
  holder,
}: {
  awardKey: string
  awardName: string
  holder: string | null
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState<AdminState, FormData>(setChampionshipHolderAction, {})
  const [clearPending, startClear] = useTransition()
  const [clearState, setClearState] = useState<AdminState>({})

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])

  function clear() {
    if (!window.confirm(`Clear the current holder of ${awardName}? The showcase will show Unclaimed.`)) return
    setClearState({})
    startClear(async () => {
      const result = await clearChampionshipHolderAction(awardKey)
      setClearState(result)
      if (result.ok) router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="awardKey" value={awardKey} />
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted-foreground">
          Player gamertag
          <input
            name="gamertag"
            required
            maxLength={32}
            defaultValue={holder ?? ''}
            placeholder="Enter exact gamertag"
            className={field}
            aria-label={`New holder gamertag for ${awardName}`}
          />
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Saving…' : 'Set holder'}
        </Button>
        {holder ? (
          <Button type="button" size="sm" variant="outline" disabled={clearPending} onClick={clear}>
            {clearPending ? 'Clearing…' : 'Clear'}
          </Button>
        ) : null}
      </form>
      <p role="status" className="min-h-4 text-xs">
        {pending ? <span className="text-muted-foreground">Setting holder…</span> : null}
        {!pending && state.error ? <span className="text-destructive">{state.error}</span> : null}
        {!pending && state.ok ? <span className="text-success">{state.message}</span> : null}
        {!clearPending && clearState.error ? <span className="text-destructive">{clearState.error}</span> : null}
        {!clearPending && clearState.ok ? <span className="text-success">{clearState.message}</span> : null}
      </p>
    </div>
  )
}
