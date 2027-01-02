'use client'

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { reviewPartnerAction, type PartnerAdminAction } from '@/app/actions/partners'
import { Button } from '@/components/ui/button'
import { PARTNER_STATUS_LABEL, type PartnerApplication } from '@/lib/partner-catalog'

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—')

type RowState = { pending: boolean; message: { text: string; error: boolean } | null }

export function AdminPartnerTable({ applications }: { applications: PartnerApplication[] }) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [, start] = useTransition()
  const [states, setStates] = useState<Record<string, RowState['message']>>({})

  function run(userId: string, action: PartnerAdminAction, note: string) {
    setBusyId(userId)
    setStates((s) => ({ ...s, [userId]: null }))
    start(async () => {
      const result = await reviewPartnerAction(userId, action, note)
      setStates((s) => ({
        ...s,
        [userId]: result.error ? { text: result.error, error: true } : { text: result.message ?? 'Saved.', error: false },
      }))
      setBusyId(null)
    })
  }

  if (!applications.length) {
    return <p className="text-sm text-muted-foreground">No partner applications yet.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] text-left text-sm">
        <thead className="border-b border-border text-xs text-muted-foreground uppercase">
          <tr>
            <th className="py-2 pr-3">Applicant</th>
            <th className="py-2 pr-3">Twitch / Kick metrics</th>
            <th className="py-2 pr-3">Screenshot</th>
            <th className="py-2 pr-3">Status</th>
            <th className="py-2">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {applications.map((app) => {
            const busy = busyId === app.userId
            const message = states[app.userId]
            const noteId = `note-${app.userId}`
            return (
              <tr key={app.userId} className="align-top">
                <td className="py-3 pr-3">
                  <p className="font-semibold">{app.handle}</p>
                  <p className="text-xs text-muted-foreground">{app.email}</p>
                  <a href={app.channelUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block max-w-[220px] truncate text-xs text-accent hover:underline">
                    {app.channelUrl}
                  </a>
                  <p className="mt-1 text-xs text-muted-foreground">{app.primaryGames}</p>
                  <p className="mt-1 max-w-[260px] text-xs text-pretty text-muted-foreground">{app.pitch}</p>
                </td>
                <td className="py-3 pr-3 text-xs whitespace-nowrap">
                  <p className="capitalize">{app.platform}</p>
                  <p>{app.followers.toLocaleString('en-US')} followers</p>
                  <p>{app.avgViewers.toLocaleString('en-US')} avg viewers (30d)</p>
                  <p>{app.weeklyHours} h/week</p>
                  <p className="mt-1 text-muted-foreground">
                    Interview: {app.interviewAt ? date(app.interviewAt) : '—'}
                    {app.interviewMethod ? ` · ${app.interviewMethod === 'discord' ? `Discord ${app.discordHandle ?? ''}` : 'Orbit Video Call'}` : ''}
                  </p>
                </td>
                <td className="py-3 pr-3">
                  <a href={app.screenshotUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-accent hover:underline">
                    Open analytics
                  </a>
                </td>
                <td className="py-3 pr-3 text-xs">
                  <span className="block font-semibold">{PARTNER_STATUS_LABEL[app.status]}</span>
                  {app.adminNote ? <span className="mt-1 block text-muted-foreground">{app.adminNote}</span> : null}
                </td>
                <td className="py-3">
                  <div className="flex flex-col gap-2">
                    <input id={noteId} placeholder="Admin note (optional)" maxLength={500} defaultValue={app.adminNote ?? ''} className="w-56 rounded-lg border border-input bg-secondary/60 px-2 py-1 text-xs" />
                    <div className="flex flex-wrap gap-2">
                      {app.status === 'UNDER_REVIEW' ? (
                        <Button size="sm" disabled={busy} onClick={() => run(app.userId, 'approve_interview', (document.getElementById(noteId) as HTMLInputElement | null)?.value ?? '')} className="px-3">
                          Approve for Interview
                        </Button>
                      ) : null}
                      {app.status === 'INTERVIEW_APPROVED' ? (
                        <Button size="sm" disabled={busy} onClick={() => run(app.userId, 'pass_interview', (document.getElementById(noteId) as HTMLInputElement | null)?.value ?? '')} className="px-3">
                          Mark Interview Passed &amp; Unlock Step 3 Checkout
                        </Button>
                      ) : null}
                      {app.status === 'PAYMENT_UNLOCKED' ? (
                        <Button size="sm" disabled={busy} onClick={() => run(app.userId, 'activate', (document.getElementById(noteId) as HTMLInputElement | null)?.value ?? '')} className="px-3">
                          Activate Partner Seat
                        </Button>
                      ) : null}
                      {app.status !== 'ACTIVE' && app.status !== 'REJECTED' ? (
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => run(app.userId, 'reject', (document.getElementById(noteId) as HTMLInputElement | null)?.value ?? '')} className="px-3">
                          Reject
                        </Button>
                      ) : null}
                      {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
                    </div>
                    {message ? (
                      <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-xs text-destructive' : 'text-xs text-success'}>
                        {message.text}
                      </p>
                    ) : null}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
