'use client'

import { useActionState, useEffect, useState } from 'react'
import { Coins, Loader2 } from 'lucide-react'
import { grantCloutbucksAction, type AdminState } from '@/app/actions/admin'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const fieldClass =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

/**
 * Each submit carries its own request id, so a double click or a retry after a dropped connection credits the
 * wallet once. A new id is issued after every completed grant.
 */
export function GrantCloutbucksForm({ emails }: { emails: string[] }) {
  const [state, formAction, pending] = useActionState<AdminState, FormData>(grantCloutbucksAction, {})
  const [requestId, setRequestId] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setRequestId(crypto.randomUUID()), 0)
    return () => clearTimeout(timer)
  }, [state])

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Account email
          <input
            name="email"
            type="email"
            required
            list="grant-emails"
            autoComplete="off"
            placeholder="player@example.com"
            className={cn(fieldClass, 'text-foreground')}
          />
          <datalist id="grant-emails">
            {emails.map((email) => (
              <option key={email} value={email} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          CloutBucks
          <input
            name="amount"
            inputMode="decimal"
            required
            pattern="\d{1,6}(\.\d{1,2})?"
            placeholder="100"
            className={cn(fieldClass, 'text-foreground')}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Note (optional, kept in the audit log)
        <input name="note" maxLength={140} placeholder="Tournament prize, make-good, test credit" className={cn(fieldClass, 'text-foreground')} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !requestId}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Coins aria-hidden="true" />}
          Give CloutBucks
        </Button>
        {state.error ? (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        ) : state.message ? (
          <p role="status" className="text-sm text-success">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  )
}
