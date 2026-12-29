'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Coins, Loader2, Swords } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Joins an open match (arena match, Go Live lobby or scheduled match) and locks the viewer into the opponent slot.
 * When the host put up a wager, the button names the stake and asks for one more tap before CloutBucks are matched.
 */
export function AcceptMatchButton({
  matchId,
  wagerCb = 0,
  label = 'Accept Challenge · Join Match',
  className,
}: {
  matchId: string
  wagerCb?: number
  label?: string
  className?: string
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')

  async function accept() {
    setError('')
    setPending(true)
    try {
      const res = await fetch('/api/matches/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ matchId }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(typeof json?.error === 'string' ? json.error : json?.error?.message ?? 'Could not join this match.')
      }
      setConfirming(false)
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join this match.')
    } finally {
      setPending(false)
    }
  }

  const needsConfirm = wagerCb > 0 && !confirming

  return (
    <div className={`flex flex-col items-start gap-2 ${className ?? ''}`}>
      {wagerCb > 0 ? (
        <p className="flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">
          <Coins className="size-3.5" aria-hidden="true" />
          {wagerCb.toLocaleString('en-US')} CB wager · winner takes {(wagerCb * 2).toLocaleString('en-US')} CB
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="lg" disabled={pending} onClick={() => (needsConfirm ? setConfirming(true) : void accept())} className="gap-2">
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Swords className="size-4" aria-hidden="true" />}
          {pending ? 'Joining…' : confirming ? `Match ${wagerCb.toLocaleString('en-US')} CB and join` : label}
        </Button>
        {confirming && !pending ? (
          <Button size="lg" variant="outline" onClick={() => setConfirming(false)}>
            Not now
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
