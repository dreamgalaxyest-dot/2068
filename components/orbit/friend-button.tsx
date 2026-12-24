'use client'

import { useState } from 'react'
import { Check, UserPlus, UserRoundX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { FriendState } from '@/lib/social/friends'

const NEXT: Record<FriendState, { action: string; label: string }> = {
  none: { action: 'request', label: 'Add friend' },
  outgoing: { action: 'cancel', label: 'Request sent · cancel' },
  incoming: { action: 'accept', label: 'Accept request' },
  friends: { action: 'remove', label: 'Friends · remove' },
}

export function FriendButton({ userId, initial }: { userId: string; initial: FriendState }) {
  const [state, setState] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { action, label } = NEXT[state]
  const Icon = state === 'friends' ? Check : state === 'outgoing' ? UserRoundX : UserPlus

  async function click() {
    setBusy(true)
    setError('')
    const res = await fetch('/api/friends', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, userId }) })
    const json = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return setError(json.error ?? 'Could not update.')
    setState(json.state)
  }

  return (
    <div className="flex flex-col gap-1">
      <Button variant={state === 'none' || state === 'incoming' ? 'default' : 'outline'} disabled={busy} onClick={() => void click()} className="gap-2">
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </Button>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}
