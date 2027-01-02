'use client'

import { useActionState, useState } from 'react'
import { CalendarClock, Loader2 } from 'lucide-react'
import { scheduleInterviewAction, type PartnerFormState } from '@/app/actions/partners'
import { Button } from '@/components/ui/button'

const fieldClass =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function InterviewScheduler({ defaultWhen, defaultMethod, defaultDiscord }: { defaultWhen?: string | null; defaultMethod?: string | null; defaultDiscord?: string | null }) {
  const [state, action, pending] = useActionState<PartnerFormState, FormData>(scheduleInterviewAction, {})
  const [method, setMethod] = useState(defaultMethod === 'discord' ? 'discord' : 'orbit')

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Interview date and time</span>
        <input
          name="interviewAt"
          type="datetime-local"
          required
          defaultValue={defaultWhen ? new Date(defaultWhen).toISOString().slice(0, 16) : ''}
          className={fieldClass}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Interview room</span>
        <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className={fieldClass}>
          <option value="orbit">Orbit Video Call</option>
          <option value="discord">Discord</option>
        </select>
      </label>
      {method === 'discord' ? (
        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-muted-foreground">Discord handle</span>
          <input name="discordHandle" required maxLength={80} defaultValue={defaultDiscord ?? ''} placeholder="yourname#0000 or @yourname" className={fieldClass} />
        </label>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
        <p role={state.error ? 'alert' : 'status'} className={state.error ? 'text-sm text-destructive' : 'text-sm text-success'}>
          {state.error ?? state.message ?? ''}
        </p>
        <Button type="submit" disabled={pending} className="px-5">
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CalendarClock aria-hidden="true" />}
          Save interview time
        </Button>
      </div>
    </form>
  )
}
