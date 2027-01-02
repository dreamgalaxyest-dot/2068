'use client'

import { useActionState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Send } from 'lucide-react'
import { submitPartnerAction, type PartnerFormState } from '@/app/actions/partners'
import { Button } from '@/components/ui/button'

const fieldClass =
  'w-full rounded-lg border border-input bg-secondary/60 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

const Label = ({ children }: { children: React.ReactNode }) => (
  <span className="text-xs font-medium text-muted-foreground">{children}</span>
)

export function PartnerApplicationForm({
  defaults,
  resubmit = false,
}: {
  defaults?: {
    handle?: string
    email?: string
    platform?: string
    channelUrl?: string
    avgViewers?: number
    followers?: number
    weeklyHours?: number
    screenshotUrl?: string
    primaryGames?: string
    pitch?: string
  }
  resubmit?: boolean
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState<PartnerFormState, FormData>(submitPartnerAction, {})

  useEffect(() => {
    if (state.ok) router.push('/partners/review')
  }, [state.ok, router])

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5">
        <Label>DGE Handle</Label>
        <input name="handle" required maxLength={64} defaultValue={defaults?.handle ?? ''} placeholder="Your DGE handle" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>Email</Label>
        <input name="email" type="email" required maxLength={254} defaultValue={defaults?.email ?? ''} placeholder="you@example.com" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>Platform</Label>
        <select name="platform" required defaultValue={defaults?.platform ?? 'twitch'} className={fieldClass}>
          <option value="twitch">Twitch</option>
          <option value="kick">Kick</option>
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>Twitch or Kick Channel URL</Label>
        <input
          name="channelUrl"
          type="url"
          required
          maxLength={500}
          defaultValue={defaults?.channelUrl ?? ''}
          placeholder="https://twitch.tv/yourchannel"
          className={fieldClass}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>30-day Avg Viewers</Label>
        <input name="avgViewers" type="number" min={0} required defaultValue={defaults?.avgViewers ?? ''} placeholder="15–25+" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>Follower Count</Label>
        <input name="followers" type="number" min={0} required defaultValue={defaults?.followers ?? ''} placeholder="300–500+" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>Weekly Hours Streamed</Label>
        <input name="weeklyHours" type="number" min={0} max={168} required defaultValue={defaults?.weeklyHours ?? ''} placeholder="6+ (25+ hours in last 30 days)" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5">
        <Label>Analytics Screenshot Link</Label>
        <input
          name="screenshotUrl"
          type="url"
          required
          maxLength={500}
          defaultValue={defaults?.screenshotUrl ?? ''}
          placeholder="https://… link to your analytics screenshot"
          className={fieldClass}
        />
      </label>
      <label className="flex flex-col gap-1.5 sm:col-span-2">
        <Label>Primary Games</Label>
        <input name="primaryGames" required maxLength={200} defaultValue={defaults?.primaryGames ?? ''} placeholder="Games you stream most" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5 sm:col-span-2">
        <Label>Pitch</Label>
        <textarea
          name="pitch"
          required
          maxLength={2000}
          rows={4}
          defaultValue={defaults?.pitch ?? ''}
          placeholder="Tell us about your community, schedule and why you fit the DGE Partner Program."
          className={fieldClass}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
        <p role={state.error ? 'alert' : 'status'} className={state.error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
          {state.error ?? 'Submitting sends your application for review (UNDER_REVIEW).'}
        </p>
        <Button type="submit" disabled={pending} className="px-5">
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
          {resubmit ? 'Resubmit application' : 'Submit application'}
        </Button>
      </div>
    </form>
  )
}
