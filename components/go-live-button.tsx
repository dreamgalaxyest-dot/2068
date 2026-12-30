'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Coins, Radio } from 'lucide-react'
import { goLiveAction } from '@/app/actions/lobby'
import { WagerField } from '@/components/matches/wager-field'
import { Button } from '@/components/ui/button'

/** Opens a Go Live lobby and sends the host straight to the setup screen. An optional wager is escrowed when the lobby opens. */
export function GoLiveButton({
  notForFame = false,
  label = 'Go Live',
  allowWager = false,
}: {
  notForFame?: boolean
  label?: string
  allowWager?: boolean
}) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [wagerOpen, setWagerOpen] = useState(false)
  const [stakeCb, setStakeCb] = useState(0)
  const [pending, startTransition] = useTransition()

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={pending}
          onClick={() => {
            setError('')
            startTransition(async () => {
              const res = await goLiveAction({ notForFame, stakeCb })
              if (res.error || !res.id) setError(res.error ?? 'Could not open the lobby.')
              else router.push(`/lobby/${res.id}`)
            })
          }}
        >
          <Radio className="size-4" aria-hidden="true" /> {pending ? 'Opening...' : stakeCb > 0 ? `${label} · ${stakeCb.toLocaleString('en-US')} CB` : label}
        </Button>
        {allowWager ? (
          <Button type="button" variant="outline" aria-expanded={wagerOpen} onClick={() => setWagerOpen((v) => !v)}>
            <Coins className="size-4" aria-hidden="true" /> {wagerOpen ? 'Hide wager' : 'Add wager'}
          </Button>
        ) : null}
      </div>
      {allowWager && wagerOpen ? <WagerField value={stakeCb} onChange={setStakeCb} disabled={pending} className="max-w-md" /> : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}
