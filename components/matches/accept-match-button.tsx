'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Swords } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Joins an open match (arena match, Go Live lobby or scheduled match) and locks the viewer into the opponent slot. */
export function AcceptMatchButton({
  matchId,
  label = 'Accept Challenge · Join Match',
  className,
}: {
  matchId: string
  label?: string
  className?: string
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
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
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join this match.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={`flex flex-col items-start gap-1.5 ${className ?? ''}`}>
      <Button size="lg" disabled={pending} onClick={() => void accept()} className="gap-2">
        {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Swords className="size-4" aria-hidden="true" />}
        {pending ? 'Joining…' : label}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
